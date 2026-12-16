import type {PlaybackRate, TSequence} from 'remotion';
import {Internals} from 'remotion';

export const getLoopDisplay = ({
	loop,
	mediaDurationInSeconds,
	playbackRate,
	trimAfter,
	trimBefore,
	sequenceDurationInFrames,
	compFps,
}: {
	loop: boolean;
	mediaDurationInSeconds: number | null;
	trimAfter: number | undefined;
	trimBefore: number | undefined;
	sequenceDurationInFrames: number;
	playbackRate: PlaybackRate;
	compFps: number;
}): TSequence['loopDisplay'] => {
	if (!loop || (!mediaDurationInSeconds && trimAfter === undefined)) {
		return undefined;
	}

	const sourceLength = Internals.calculateMediaDuration({
		mediaDurationInFrames: (mediaDurationInSeconds ?? Infinity) * compFps,
		playbackRate: 1,
		trimAfter,
		trimBefore,
	});

	const period = Internals.getPlaybackDuration(
		playbackRate,
		sourceLength,
		sequenceDurationInFrames,
	);
	// With an extended callback, a later pass of an enclosing loop can
	// reach the source end even when the first pass never gets there.
	const durationInFrames = Number.isFinite(period)
		? period
		: sequenceDurationInFrames;
	if (durationInFrames <= 0 || !Number.isFinite(durationInFrames))
		return undefined;

	return {
		sourceDurationInFrames: sourceLength,
		numberOfTimes: sequenceDurationInFrames / durationInFrames,
		startOffset: 0,
		durationInFrames,
	};
};
