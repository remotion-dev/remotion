import {Internals, type PlaybackRate} from 'remotion';

export const getMediaTrimAfter = ({
	durationInFrames,
	trimAfter,
	trimBefore,
}: {
	readonly durationInFrames: number | undefined;
	readonly trimAfter: number | undefined;
	readonly trimBefore: number | undefined;
}) => {
	const durationAsTrimAfter =
		durationInFrames === undefined
			? undefined
			: (trimBefore ?? 0) + durationInFrames;
	if (durationAsTrimAfter === undefined) {
		return trimAfter;
	}

	return trimAfter === undefined
		? durationAsTrimAfter
		: Math.min(trimAfter, durationAsTrimAfter);
};

export const getVideoSequenceDuration = ({
	durationInFrames,
	loop,
	playbackRate,
	maxFrames,
	startsAt,
	trimAfter,
	trimBefore,
}: {
	readonly durationInFrames: number | undefined;
	readonly loop: boolean;
	readonly playbackRate: PlaybackRate;
	readonly maxFrames: number;
	readonly startsAt: number;
	readonly trimAfter: number | undefined;
	readonly trimBefore: number | undefined;
}) => {
	if (loop) {
		return undefined;
	}

	const trimDuration =
		trimAfter === undefined ? Infinity : trimAfter - (trimBefore ?? 0);
	const contentDuration = Math.min(durationInFrames ?? Infinity, trimDuration);
	if (!Number.isFinite(contentDuration)) return undefined;
	const start = Internals.getPlaybackPosition(playbackRate, startsAt);
	const end = Internals.getPlaybackDuration(
		playbackRate,
		contentDuration + start,
		Math.max(0, maxFrames + startsAt),
	);
	return end === Infinity ? undefined : end - startsAt;
};
