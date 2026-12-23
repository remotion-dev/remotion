import type {Caption} from '@remotion/captions';
import type {CaptionFragment, TRenderAsset} from 'remotion/no-react';

export const createCaptionMerger = () => {
	const merged: CaptionFragment[] = [];
	let active: CaptionFragment[] = [];
	const append = (fragments: CaptionFragment[], offset: number) => {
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
	};

	return {append, merged};
};

export const createCaptionCollector = (everyNthFrame: number) => {
	const {append, merged} = createCaptionMerger();
	const pending = new Map<
		number,
		{fragments: CaptionFragment[]; offset: number}
	>();
	let nextIndex = 0;

	const addFrame = (index: number, frame: number, assets: TRenderAsset[]) => {
		if (index < nextIndex) {
			return;
		}

		const fragments = assets.flatMap((asset) =>
			asset.type === 'captions' ? asset.fragments : [],
		);
		const offset = index * everyNthFrame - frame;
		if (index !== nextIndex) {
			pending.set(index, {fragments, offset});
			return;
		}

		append(fragments, offset);
		nextIndex++;
		let batch = pending.get(nextIndex);
		while (batch) {
			pending.delete(nextIndex);
			append(batch.fragments, batch.offset);
			nextIndex++;
			batch = pending.get(nextIndex);
		}
	};

	const getCaptions = (fps: number): Caption[] => {
		const toMs = (frame: number) => {
			const milliseconds = (frame * 1000) / fps;
			const rounded = Math.round(milliseconds);
			return Math.abs(milliseconds - rounded) < 1e-7 ? rounded : milliseconds;
		};

		return merged
			.sort((a, b) => a.startFrame - b.startFrame)
			.map(({caption, startFrame, endFrame, timestampFrame}) => ({
				...caption,
				startMs: toMs(startFrame),
				endMs: toMs(endFrame),
				timestampMs:
					timestampFrame === null
						? null
						: toMs(Math.max(startFrame, Math.min(endFrame, timestampFrame))),
			}));
	};

	return {addFrame, getCaptions};
};
