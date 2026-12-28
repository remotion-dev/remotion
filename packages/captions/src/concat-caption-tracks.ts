import type {Caption} from './caption';

export type TrackBoundary = {
	/** Index of the caption in the track's captions array. */
	captionIndex: number;
	source: string;
	compositionFrame: number;
	localFrame: number;
	/** Timestamp in output frames before clipping it to the rendered range. */
	timestampFrame: number | null;
};

export type TrackBoundaries = {
	start: TrackBoundary[];
	end: TrackBoundary[];
};

// Keep this type and the boundary matching in sync with core/src/merge-captions.ts.
export type CaptionTrack = {
	/** Captions relative to the beginning of the rendered output. */
	captions: Caption[];
	fps: number;
	durationInFrames: number;
	/** Preserve these entries when serializing a track for concatCaptionTracks(). */
	boundaries: TrackBoundaries;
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
	let durationInFrames = 0;
	let first: TrackBoundary[] = [];
	let last: TrackBoundary[] = [];
	const merged: {
		caption: Caption;
		startFrame: number;
		endFrame: number;
		timestampFrame: number | null;
	}[] = [];

	for (const track of tracks) {
		if (track.fps !== fps) {
			throw new Error(
				'All tracks passed to concatCaptionTracks() must have the same fps.',
			);
		}

		const {start, end} = track.boundaries;
		const indices: number[] = [];
		// Match each continuation once, in the order it appeared at the cut.
		for (const edge of start) {
			const caption = track.captions[edge.captionIndex];
			const match = last.findIndex((candidate) => {
				const previous = merged[candidate.captionIndex].caption;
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

		// A displayed timestamp is clamped to the cut. Restore the original
		// position before joining a cue that continues through either edge.
		const timestamps = track.captions.map(({timestampMs}) =>
			timestampMs === null ? null : (timestampMs * fps) / 1000,
		);
		for (const edge of [...start, ...end]) {
			timestamps[edge.captionIndex] = edge.timestampFrame;
		}

		for (const [index, caption] of track.captions.entries()) {
			const timestamp = timestamps[index];
			const timestampFrame =
				timestamp === null ? null : timestamp + durationInFrames;
			const endFrame = (caption.endMs * fps) / 1000 + durationInFrames;
			const previous = indices[index];
			if (previous === undefined) {
				indices[index] = merged.length;
				merged.push({
					caption,
					startFrame: (caption.startMs * fps) / 1000 + durationInFrames,
					endFrame,
					timestampFrame,
				});
			} else {
				const existing = merged[previous];
				existing.endFrame = endFrame;
				if (timestampFrame !== null) {
					existing.timestampFrame = Math.max(
						existing.timestampFrame ?? timestampFrame,
						timestampFrame,
					);
				}
			}
		}

		const remap = (edge: TrackBoundary) => ({
			...edge,
			captionIndex: indices[edge.captionIndex],
		});
		if (durationInFrames === 0) {
			first = start.map(remap);
		}

		last = end.map(remap);
		durationInFrames += track.durationInFrames;
	}

	const toMs = (frame: number) => {
		const milliseconds = (frame * 1000) / fps;
		const rounded = Math.round(milliseconds);
		return Math.abs(milliseconds - rounded) < 1e-7 ? rounded : milliseconds;
	};

	const boundary = (edge: TrackBoundary) => ({
		...edge,
		timestampFrame: merged[edge.captionIndex].timestampFrame,
	});

	return {
		fps,
		durationInFrames,
		captions: merged.map(({caption, startFrame, endFrame, timestampFrame}) => ({
			...caption,
			startMs: toMs(startFrame),
			endMs: toMs(endFrame),
			timestampMs:
				timestampFrame === null
					? null
					: toMs(Math.max(startFrame, Math.min(endFrame, timestampFrame))),
		})),
		boundaries: {start: first.map(boundary), end: last.map(boundary)},
	};
};
