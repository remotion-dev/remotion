import type {LoopDisplay, PlaybackRate} from 'remotion';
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
}): LoopDisplay | undefined => {
	if (!loop || (!mediaDurationInSeconds && trimAfter === undefined)) {
		return undefined;
	}

	const sourceLength = Internals.calculateMediaDuration({
		mediaDurationInFrames: (mediaDurationInSeconds ?? Infinity) * compFps,
		playbackRate: 1,
		trimAfter,
		trimBefore,
	});

	const durationInFrames = Internals.getPlaybackDuration(
		playbackRate,
		sourceLength,
		sequenceDurationInFrames,
	);
	if (!Number.isFinite(durationInFrames)) return undefined;
	const maxTimes = sequenceDurationInFrames / durationInFrames;

	return {
		numberOfTimes: maxTimes,
		startOffset: 0,
		durationInFrames,
	};
};
