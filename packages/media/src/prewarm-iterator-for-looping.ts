import type {VideoSampleSink} from 'mediabunny';
import type {CanvasAheadOfTimeIterator} from './canvas-ahead-of-time';
import {canvasesAheadOfTime, makeStableFramePool} from './canvas-ahead-of-time';
import {snapToTrackTimeResolution} from './helpers/has-frame-started';
import type {PreviewFrameResize} from './resize-preview-sample';

export const makePrewarmedVideoIteratorCache = (
	videoSink: VideoSampleSink,
	timeResolution: number,
	getResize: () => PreviewFrameResize | null,
) => {
	const stableFramePool = makeStableFramePool();
	const prewarmedVideoIterators: Map<number, CanvasAheadOfTimeIterator> =
		new Map();

	const prewarmIteratorForLooping = ({timeToSeek}: {timeToSeek: number}) => {
		const snapped = snapToTrackTimeResolution(timeToSeek, timeResolution);
		if (!prewarmedVideoIterators.has(snapped)) {
			prewarmedVideoIterators.set(
				snapped,
				canvasesAheadOfTime(videoSink, snapped, getResize, stableFramePool),
			);
		}
	};

	const makeIteratorOrUsePrewarmed = (timeToSeek: number) => {
		const snapped = snapToTrackTimeResolution(timeToSeek, timeResolution);
		const prewarmedIterator = prewarmedVideoIterators.get(snapped);
		if (prewarmedIterator) {
			prewarmedVideoIterators.delete(snapped);
			return prewarmedIterator;
		}

		return canvasesAheadOfTime(videoSink, snapped, getResize, stableFramePool);
	};

	const clear = () => {
		for (const iterator of prewarmedVideoIterators.values()) {
			// Closing an iterator whose decoder was reclaimed rejects.
			iterator.closeIterator().catch(() => undefined);
		}

		prewarmedVideoIterators.clear();
	};

	return {
		prewarmIteratorForLooping,
		hasPrewarmed: (time: number) =>
			prewarmedVideoIterators.has(
				snapToTrackTimeResolution(time, timeResolution),
			),
		makeIteratorOrUsePrewarmed,
		clear,
		destroy: () => {
			stableFramePool.dispose();
			clear();
		},
	};
};

export type PrewarmedVideoIteratorCache = ReturnType<
	typeof makePrewarmedVideoIteratorCache
>;
