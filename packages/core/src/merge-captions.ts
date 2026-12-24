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

export type CaptionTrack = {
	/** Captions relative to the beginning of the rendered output. */
	captions: CaptionFragment['caption'][];
	fps: number;
	durationInFrames: number;
	/** Preserve these entries when serializing a track for concatCaptionTracks(). */
	boundaries: {start: TrackBoundary[]; end: TrackBoundary[]};
};

type Cue = Pick<
	CaptionFragment,
	'caption' | 'startFrame' | 'endFrame' | 'timestampFrame'
>;

const createCaptionMerger = (fps: number) => {
	const merged: Cue[] = [];
	let durationInFrames = 0;
	let first: Boundary[] = [];
	let last: Boundary[] = [];

	// Frames and whole tracks use the same join. Keep the order of the cues
	// at each edge independently of the order in which they first appeared.
	const append = (
		cues: Cue[],
		start: Boundary[],
		end: Boundary[],
		duration: number,
	) => {
		const offset = durationInFrames;
		durationInFrames += duration;
		if (cues.length === 0) {
			last = [];
			return;
		}

		const indices: number[] = [];
		for (const edge of start) {
			const {caption} = cues[edge.captionIndex];
			const match = last.findIndex((candidate) => {
				const previous = merged[candidate.captionIndex].caption;
				// A cut can skip ahead in the source. At a continuous frame
				// boundary both sides must agree on the local playback clock.
				return (
					candidate.source === edge.source &&
					previous.text === caption.text &&
					previous.confidence === caption.confidence &&
					previous.pageBreakAfter === caption.pageBreakAfter &&
					(candidate.compositionFrame === edge.compositionFrame
						? Math.abs(candidate.localFrame - edge.localFrame) < 1e-7
						: candidate.compositionFrame < edge.compositionFrame &&
							candidate.localFrame <= edge.localFrame)
				);
			});
			if (match !== -1) {
				const [previous] = last.splice(match, 1);
				indices[edge.captionIndex] = previous.captionIndex;
			}
		}

		for (const [index, cue] of cues.entries()) {
			const timestampFrame =
				cue.timestampFrame === null ? null : cue.timestampFrame + offset;
			const previous = indices[index];
			if (previous === undefined) {
				indices[index] = merged.length;
				merged.push({
					caption: cue.caption,
					startFrame: cue.startFrame + offset,
					endFrame: cue.endFrame + offset,
					timestampFrame,
				});
			} else {
				const existing = merged[previous];
				existing.endFrame = cue.endFrame + offset;
				if (timestampFrame !== null) {
					existing.timestampFrame = Math.max(
						existing.timestampFrame ?? timestampFrame,
						timestampFrame,
					);
				}
			}
		}

		const remap = (edge: Boundary) => ({
			...edge,
			captionIndex: indices[edge.captionIndex],
		});
		if (offset === 0) {
			first = start.map(remap);
		}

		last = end.map(remap);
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

	return {append, getTrack};
};

/**
 * Join one or more rendered ranges with the same fps, in output order.
 * A track without captions still contributes its full duration.
 */
export const concatCaptionTracks = (
	tracks: readonly CaptionTrack[],
): CaptionTrack => {
	if (tracks.length === 0) {
		throw new Error('concatCaptionTracks() requires at least one track.');
	}

	const {fps} = tracks[0];
	const merger = createCaptionMerger(fps);
	for (const track of tracks) {
		if (track.fps !== fps) {
			throw new Error(
				'All tracks passed to concatCaptionTracks() must have the same fps.',
			);
		}

		const cues = track.captions.map((caption) => ({
			caption,
			startFrame: (caption.startMs * fps) / 1000,
			endFrame: (caption.endMs * fps) / 1000,
			timestampFrame:
				caption.timestampMs === null
					? null
					: (caption.timestampMs * fps) / 1000,
		}));
		const {start, end} = track.boundaries;
		// The displayed timestamp is clamped to the cut. Restore its position
		// before joining a cue that continues through one or both edges.
		for (const edge of [...start, ...end]) {
			cues[edge.captionIndex].timestampFrame = edge.timestampFrame;
		}

		merger.append(cues, start, end, track.durationInFrames);
	}

	return merger.getTrack();
};

export const createCaptionCollector = (
	composition: Pick<VideoConfig, 'id' | 'fps'>,
	everyNthFrame: number,
) => {
	const {append, getTrack} = createCaptionMerger(
		composition.fps / everyNthFrame,
	);
	const pending = new Map<
		number,
		{fragments: CaptionFragment[]; frame: number}
	>();
	let nextIndex = 0;

	const addFrame = (index: number, frame: number, assets: TRenderAsset[]) => {
		if (index < nextIndex) {
			return;
		}

		const fragments = assets.flatMap((asset) =>
			asset.type === 'captions' ? asset.fragments : [],
		);
		pending.set(index, {fragments, frame});
		let batch = pending.get(nextIndex);
		while (batch) {
			pending.delete(nextIndex);
			nextIndex++;
			const start: Boundary[] = [];
			const end: Boundary[] = [];
			const from = batch.frame;
			const through = from + everyNthFrame;
			// Sorting each frame before assigning indices keeps the output in
			// time order without having to reindex the boundaries afterwards.
			batch.fragments.sort((a, b) => a.startFrame - b.startFrame);
			const cues = batch.fragments.map((fragment, captionIndex) => {
				const {
					caption,
					origin,
					playbackRate,
					localStart,
					localEnd,
					startFrame,
					endFrame,
					timestampFrame,
				} = fragment;
				// React ids differ across tabs. Identify the source cue and its
				// placement in the composition, including the current loop pass.
				const source = JSON.stringify([
					composition.id,
					composition.fps,
					origin,
					playbackRate,
					fragment.index,
					caption.startMs,
					caption.endMs,
					caption.timestampMs,
				]);
				if (Math.abs(startFrame - from) < 1e-7) {
					start.push({
						captionIndex,
						source,
						compositionFrame: from,
						localFrame: localStart,
					});
				}

				if (Math.abs(endFrame - through) < 1e-7) {
					end.push({
						captionIndex,
						source,
						compositionFrame: through,
						localFrame: localEnd,
					});
				}

				return {
					caption,
					startFrame: (startFrame - from) / everyNthFrame,
					endFrame: (endFrame - from) / everyNthFrame,
					timestampFrame:
						timestampFrame === null
							? null
							: (timestampFrame - from) / everyNthFrame,
				};
			});
			append(cues, start, end, 1);
			batch = pending.get(nextIndex);
		}
	};

	return {addFrame, getTrack};
};
