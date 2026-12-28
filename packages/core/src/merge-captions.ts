import type {CaptionFragment} from './CompositionManager.js';
import type {TRenderAsset} from './no-react.js';
import type {VideoConfig} from './video-config.js';

type Boundary = {
	captionIndex: number;
	source: string;
	compositionFrame: number;
	localFrame: number;
};

type TrackBoundary = Boundary & {timestampFrame: number | null};

type TrackBoundaries = {
	start: TrackBoundary[];
	end: TrackBoundary[];
};

// Keep this type and the boundary matching in sync with captions/src/concat-caption-tracks.ts.
export type CaptionTrack = {
	/** Captions relative to the beginning of the rendered output. */
	captions: CaptionFragment['caption'][];
	fps: number;
	durationInFrames: number;
	/** Preserve these entries when serializing a track for concatCaptionTracks(). */
	boundaries: TrackBoundaries;
};

type Cue = Pick<
	CaptionFragment,
	'caption' | 'startFrame' | 'endFrame' | 'timestampFrame'
>;

export const createCaptionCollector = (
	composition: Pick<VideoConfig, 'id' | 'fps'>,
	everyNthFrame: number,
) => {
	const fps = composition.fps / everyNthFrame;
	const merged: Cue[] = [];
	const first: Boundary[] = [];
	let last: Boundary[] = [];
	let durationInFrames = 0;
	const pending = new Map<
		number,
		{fragments: CaptionFragment[]; frame: number}
	>();

	const appendFrame = (frame: number, fragments: CaptionFragment[]) => {
		const end: Boundary[] = [];
		// Keep the order at each cut independent of when the cues first appeared.
		fragments.sort((a, b) => a.startFrame - b.startFrame);
		for (const fragment of fragments) {
			const {caption, startFrame, endFrame, localStart, localEnd} = fragment;
			// React ids differ across tabs. Identify the source cue and its
			// placement in the composition, including the current loop pass.
			const source = JSON.stringify([
				composition.id,
				composition.fps,
				fragment.origin,
				fragment.playbackRate,
				fragment.index,
				caption.startMs,
				caption.endMs,
				caption.timestampMs,
			]);
			const atStart = Math.abs(startFrame - frame) < 1e-7;
			const match = atStart
				? last.findIndex((candidate) => {
						const previous = merged[candidate.captionIndex].caption;
						// A cut can skip ahead in the source. At a continuous frame
						// boundary both sides must agree on the local playback clock.
						return (
							candidate.source === source &&
							previous.text === caption.text &&
							previous.confidence === caption.confidence &&
							previous.pageBreakAfter === caption.pageBreakAfter &&
							(candidate.compositionFrame === frame
								? Math.abs(candidate.localFrame - localStart) < 1e-7
								: candidate.compositionFrame < frame &&
									candidate.localFrame <= localStart)
						);
					})
				: -1;
			const timestampFrame =
				fragment.timestampFrame === null
					? null
					: fragment.timestampFrame - frame + durationInFrames;
			const captionIndex =
				match === -1 ? merged.length : last.splice(match, 1)[0].captionIndex;
			if (match === -1) {
				merged.push({
					caption,
					startFrame: startFrame - frame + durationInFrames,
					endFrame: endFrame - frame + durationInFrames,
					timestampFrame,
				});
			} else {
				const existing = merged[captionIndex];
				existing.endFrame = endFrame - frame + durationInFrames;
				if (timestampFrame !== null) {
					existing.timestampFrame = Math.max(
						existing.timestampFrame ?? timestampFrame,
						timestampFrame,
					);
				}
			}

			if (durationInFrames === 0 && atStart) {
				first.push({
					captionIndex,
					source,
					compositionFrame: frame,
					localFrame: localStart,
				});
			}

			if (Math.abs(endFrame - (frame + 1)) < 1e-7) {
				end.push({
					captionIndex,
					source,
					compositionFrame: frame + 1,
					localFrame: localEnd,
				});
			}
		}

		last = end;
		durationInFrames++;
	};

	const addFrame = (index: number, frame: number, assets: TRenderAsset[]) => {
		if (index < durationInFrames) {
			return;
		}

		const fragments = assets.flatMap((asset) =>
			asset.type === 'captions' ? asset.fragments : [],
		);
		pending.set(index, {fragments, frame});
		let batch = pending.get(durationInFrames);
		while (batch) {
			pending.delete(durationInFrames);
			appendFrame(batch.frame, batch.fragments);
			batch = pending.get(durationInFrames);
		}
	};

	const getTrack = (): CaptionTrack => {
		const toMs = (frame: number) => {
			const milliseconds = (frame * 1000) / fps;
			const rounded = Math.round(milliseconds);
			return Math.abs(milliseconds - rounded) < 1e-7 ? rounded : milliseconds;
		};

		const boundary = (edge: Boundary): TrackBoundary => ({
			...edge,
			timestampFrame: merged[edge.captionIndex].timestampFrame,
		});

		return {
			fps,
			durationInFrames,
			captions: merged.map(
				({caption, startFrame, endFrame, timestampFrame}) => ({
					...caption,
					startMs: toMs(startFrame),
					endMs: toMs(endFrame),
					timestampMs:
						timestampFrame === null
							? null
							: toMs(Math.max(startFrame, Math.min(endFrame, timestampFrame))),
				}),
			),
			boundaries: {start: first.map(boundary), end: last.map(boundary)},
		};
	};

	return {addFrame, getTrack};
};
