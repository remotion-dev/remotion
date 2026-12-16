import {getPlaybackDuration, type PlaybackRate} from './playback-rate.js';

export const resolveSequenceContentDuration = ({
	durationInFrames,
}: {
	durationInFrames: number | undefined;
}): number => {
	return durationInFrames ?? Infinity;
};

// Length of an item in its parent timeline. `durationInFrames` is measured in
// the child clock.
export const resolveSequenceDuration = ({
	durationInFrames,
	playbackRate,
	loop,
}: {
	durationInFrames: number | undefined;
	playbackRate: PlaybackRate | undefined;
	loop: boolean | undefined;
}): number | ((untilFrame: number) => number) => {
	if (loop) {
		return Infinity;
	}

	const duration = resolveSequenceContentDuration({durationInFrames});
	return typeof playbackRate === 'function'
		? (untilFrame) => getPlaybackDuration(playbackRate, duration, untilFrame)
		: duration / (playbackRate ?? 1);
};
