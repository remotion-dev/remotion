import type {LoopDisplay} from 'remotion';
import {Internals} from 'remotion';

export const getMediaLoopPeriod = ({
	loop,
	mediaDurationInSeconds,
	compFps,
	...timing
}: {
	loop: boolean;
	mediaDurationInSeconds: number | null;
	compFps: number;
	playbackRate: number;
	trimBefore: number | undefined;
	trimAfter: number | undefined;
}) =>
	loop
		? Internals.calculateMediaDuration({
				...timing,
				mediaDurationInFrames: (mediaDurationInSeconds ?? Infinity) * compFps,
			})
		: null;

export const getLoopDisplay = ({
	loopPeriod,
	mediaDurationInSeconds,
	sequenceDurationInFrames,
}: {
	loopPeriod: number | null;
	mediaDurationInSeconds: number | null;
	sequenceDurationInFrames: number;
}): LoopDisplay | undefined => {
	if (loopPeriod === null || !mediaDurationInSeconds) return undefined;
	return {
		numberOfTimes: sequenceDurationInFrames / loopPeriod,
		startOffset: 0,
		durationInFrames: loopPeriod,
	};
};
