import {Internals} from 'remotion';

// Distances are measured along the joined ranges. A frame is a point on
// this clock, whereas an audio interval may span a cut or a loop boundary.
export const getSourceWindow = ({
	ranges,
	position,
	duration,
	loop,
}: {
	ranges: readonly {from: number; to: number}[];
	position: number;
	duration: number;
	loop: boolean;
}) => {
	if (
		!Number.isFinite(position) ||
		!Number.isFinite(duration) ||
		duration < 0
	) {
		throw new Error(
			'Expected a finite media position and a non-negative, finite duration.',
		);
	}

	let length = 0;
	for (const {from, to} of ranges) {
		if (!(to > from)) throw new Error('Cannot play an empty source range.');
		length += to - from;
	}

	if (length === 0) return [];
	const tolerance = Number.EPSILON * Math.max(1, Math.abs(position)) * 8;
	let offset = loop ? position % length : position;
	if (loop && length - offset < tolerance) offset = 0;
	const parts: {from: number; duration: number}[] = [];
	let remaining = duration;
	do {
		for (const range of ranges) {
			const size = range.to - range.from;
			if (offset >= size) {
				offset -= size;
				continue;
			}

			const take = Math.min(remaining, size - offset);
			parts.push({from: range.from + offset, duration: take});
			if (remaining > tolerance && remaining - take === remaining) {
				throw new Error(
					'The media window is too large to resolve a loop boundary.',
				);
			}

			remaining -= take;
			if (remaining <= tolerance) return parts;
			offset = 0;
		}

		if (!loop) break;
	} while (remaining > tolerance);

	return parts;
};

type MediaTime = {
	loop: boolean;
	mediaDurationInSeconds: number | null;
	unloopedTimeInSeconds: number;
	src: string;
	trimAfter: number | undefined;
	trimBefore: number | undefined;
	fps: number;
	playbackRate: number;
	ifNoMediaDuration: 'fail' | 'infinity';
};

export const getMediaWindowInSeconds = ({
	loop,
	mediaDurationInSeconds,
	unloopedTimeInSeconds,
	src,
	trimAfter,
	trimBefore,
	fps,
	playbackRate,
	ifNoMediaDuration,
	durationInSeconds,
}: MediaTime & {durationInSeconds: number}) => {
	if (mediaDurationInSeconds === null && loop && ifNoMediaDuration === 'fail') {
		throw new Error(
			`Could not determine duration of ${src}, but "loop" was set.`,
		);
	}

	// Wrap in frames before converting to seconds, so an exact frame boundary
	// stays on the same side of a cut even after many iterations.
	const from = trimBefore ?? 0;
	const to =
		trimAfter ?? (loop ? (mediaDurationInSeconds ?? Infinity) * fps : Infinity);
	return getSourceWindow({
		ranges: [{from, to}],
		position: unloopedTimeInSeconds * playbackRate * fps,
		duration: durationInSeconds * fps,
		loop,
	}).map((segment) => ({
		from: segment.from / fps,
		duration: segment.duration / fps,
	}));
};

export const getTimeInSeconds = (options: MediaTime) =>
	getMediaWindowInSeconds({...options, durationInSeconds: 0})[0]?.from ?? null;

export const calculateEndTime = ({
	mediaDurationInSeconds,
	ifNoMediaDuration,
	src,
	trimAfter,
	trimBefore,
	fps,
}: {
	mediaDurationInSeconds: number | null;
	ifNoMediaDuration: 'fail' | 'infinity';
	src: string;
	trimAfter: number | undefined;
	trimBefore: number | undefined;
	fps: number;
}) => {
	if (mediaDurationInSeconds === null && ifNoMediaDuration === 'fail') {
		throw new Error(
			`Could not determine duration of ${src}, but "loop" was set.`,
		);
	}

	const mediaDuration =
		Internals.calculateMediaDuration({
			trimAfter,
			mediaDurationInFrames: mediaDurationInSeconds
				? mediaDurationInSeconds * fps
				: Infinity,
			// Playback rate was already specified before
			playbackRate: 1,
			trimBefore,
		}) / fps;

	return mediaDuration + (trimBefore ?? 0) / fps;
};
