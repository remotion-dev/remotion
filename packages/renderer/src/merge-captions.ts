import type {Caption} from '@remotion/captions';
import type {CaptionFragment} from 'remotion/no-react';

export const mergeCaptionFragments = (
	batches: {fragments: CaptionFragment[]; offset: number}[],
): CaptionFragment[] => {
	const merged: CaptionFragment[] = [];
	let active: CaptionFragment[] = [];
	for (const {fragments, offset} of batches) {
		const next: CaptionFragment[] = [];
		for (const fragment of fragments) {
			const {caption, index, origin, timestampFrame} = fragment;
			const startFrame = fragment.startFrame + offset;
			const endFrame = fragment.endFrame + offset;
			const timestamp =
				timestampFrame === null ? null : timestampFrame + offset;

			// A sequence's React id differs across tabs. Match the same source cue
			// and loop pass only at a shared boundary on the output timeline.
			const previous = active.find(
				(cue) =>
					Math.abs(cue.origin - origin) < 1e-7 &&
					cue.index === index &&
					cue.caption.text === caption.text &&
					cue.caption.startMs === caption.startMs &&
					cue.caption.endMs === caption.endMs &&
					cue.caption.timestampMs === caption.timestampMs &&
					cue.caption.confidence === caption.confidence &&
					cue.caption.pageBreakAfter === caption.pageBreakAfter &&
					Math.abs(cue.endFrame - startFrame) < 1e-7,
			);
			if (previous) {
				previous.endFrame = endFrame;
				if (timestamp !== null) {
					previous.timestampFrame = Math.max(
						previous.timestampFrame ?? timestamp,
						timestamp,
					);
				}

				next.push(previous);
			} else {
				const cue = {
					...fragment,
					startFrame,
					endFrame,
					timestampFrame: timestamp,
				};
				merged.push(cue);
				next.push(cue);
			}
		}

		active = next;
	}

	return merged.sort((a, b) => a.startFrame - b.startFrame);
};

export const mergeCaptions = ({
	captionsByFrame,
	framesToRender,
	fps,
	everyNthFrame,
}: {
	captionsByFrame: Map<number, CaptionFragment[]>;
	framesToRender: number[];
	fps: number;
	everyNthFrame: number;
}): Caption[] => {
	const batches = framesToRender.map((frame, position) => ({
		fragments: captionsByFrame.get(frame) ?? [],
		offset: position * everyNthFrame - frame,
	}));
	const toMs = (frame: number) => {
		const milliseconds = (frame * 1000) / fps;
		const rounded = Math.round(milliseconds);
		return Math.abs(milliseconds - rounded) < 1e-7 ? rounded : milliseconds;
	};

	return mergeCaptionFragments(batches).map(
		({caption, startFrame, endFrame, timestampFrame}) => ({
			...caption,
			startMs: toMs(startFrame),
			endMs: toMs(endFrame),
			timestampMs:
				timestampFrame === null
					? null
					: toMs(Math.max(startFrame, Math.min(endFrame, timestampFrame))),
		}),
	);
};
