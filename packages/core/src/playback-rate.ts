export type PlaybackRate = number | ((frame: number) => number);

// The keys are the callbacks themselves. Two closures with identical source can
// capture different props. Keeping the unlooped prefix also lets repeat reuse it.
const positions = new WeakMap<(frame: number) => number, number[]>();

const getPositions = (
	rate: (frame: number) => number,
	untilFrame: number,
	untilPosition: number,
) => {
	let prefix = positions.get(rate);
	if (!prefix) {
		prefix = [0];
		positions.set(rate, prefix);
	}

	while (
		prefix.length - 1 < untilFrame &&
		prefix[prefix.length - 1] < untilPosition
	) {
		const frame = prefix.length - 1;
		const value = rate(frame);
		if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
			throw new TypeError(
				`The playbackRate callback must return a positive finite number, but returned ${String(value)} at frame ${frame}.`,
			);
		}

		const next = prefix[frame] + value;
		if (!Number.isFinite(next) || next === prefix[frame]) {
			throw new RangeError(
				`The playbackRate callback cannot advance the source position at frame ${frame}.`,
			);
		}

		prefix.push(next);
	}

	return prefix;
};

export const getPlaybackPosition = (
	rate: PlaybackRate,
	frame: number,
): number => {
	if (typeof rate === 'number') return frame * rate;
	if (frame === 0) return 0;
	if (!Number.isFinite(frame)) return frame;

	const index = Math.max(0, Math.floor(frame));
	const prefix = getPositions(rate, Math.max(1, Math.ceil(frame)), Infinity);
	if (index === frame) return prefix[index];

	return prefix[index] + (frame - index) * (prefix[index + 1] - prefix[index]);
};

// Invert the same piecewise linear clock. A positive curve need never reach a
// particular distance, so only search within the available parent window.
export const getPlaybackDuration = (
	rate: PlaybackRate,
	distance: number,
	maxFrames: number | (() => number),
): number => {
	if (typeof rate === 'number') return distance / rate;
	if (distance === 0 || !Number.isFinite(distance)) return distance;
	if (distance < 0) return distance / getPlaybackPosition(rate, 1);
	// Ten steps at 0.1 reach 0.9999999999999999. Use the same tolerance
	// while filling and searching the prefix so a fresh seek and a cached
	// seek agree, without requesting the first rate of the next pass.
	const tolerance = Number.EPSILON * distance * 8;
	const target = distance - tolerance;
	// Nested sequences often only need to invert a point already reached.
	// Reading their parent's entire length here would eagerly run its ramp.
	const cached = positions.get(rate);
	const limit =
		typeof maxFrames === 'number'
			? maxFrames
			: cached && cached[cached.length - 1] >= target
				? cached.length - 1
				: maxFrames();
	if (!Number.isFinite(limit)) {
		throw new Error(
			'Expected a finite playback window when resolving a speed ramp.',
		);
	}

	const prefix = getPositions(rate, limit, target);
	let left = 0;
	let right = prefix.length - 1;
	if (prefix[right] < target) return Infinity;
	while (left + 1 < right) {
		const middle = Math.floor((left + right) / 2);
		if (prefix[middle] < target) {
			left = middle;
		} else {
			right = middle;
		}
	}

	const frame =
		prefix[right] <= distance + tolerance
			? right
			: left + (distance - prefix[left]) / (prefix[right] - prefix[left]);
	if (frame <= limit) return frame;
	return frame - limit <= Number.EPSILON * frame * 8 ? limit : Infinity;
};

export type FrameMapping = {
	readonly toLocal: (compositionFrame: number) => number;
	readonly toComposition: (localFrame: number) => number;
};

// Map a child's clock without sampling the containing React tree. The fast
// path for constant rates remains a single multiplication in useCurrentFrame.
export const createFrameMapping = ({
	parent,
	parentOrigin,
	parentRate,
	from,
	trimBefore,
	playbackRate,
	maxFrames,
}: {
	parent: FrameMapping | null;
	parentOrigin: number;
	parentRate: number;
	from: number;
	trimBefore: number;
	playbackRate: PlaybackRate;
	maxFrames: number | (() => number);
}): FrameMapping | null => {
	if (typeof playbackRate === 'number' && !parent) return null;
	return {
		toLocal: (frame) => {
			const local = parent
				? parent.toLocal(frame)
				: (frame - parentOrigin) * parentRate;
			return trimBefore + getPlaybackPosition(playbackRate, local - from);
		},
		toComposition: (frame) => {
			const local =
				from + getPlaybackDuration(playbackRate, frame - trimBefore, maxFrames);
			return parent
				? parent.toComposition(local)
				: parentOrigin + local / parentRate;
		},
	};
};

const loopRemainder = (value: number, period: number) => {
	const remainder = value % period;
	const tolerance = Number.EPSILON * Math.max(1, Math.abs(value)) * 8;
	return Math.abs(period - remainder) < tolerance ||
		Math.abs(remainder) < tolerance
		? 0
		: remainder;
};

// Source position is measured from the trim point. Unlike the wrapped source
// frame, position stays continuous across loops and can be sampled on either
// side of a frame to determine the exact audio window.
export const getPlaybackState = ({
	playbackRate,
	frame,
	startsAt,
	loopDuration,
	behavior,
}: {
	playbackRate: PlaybackRate;
	frame: number;
	startsAt: number;
	loopDuration: number | null;
	behavior: 'extend' | 'repeat';
}) => {
	const callbackFrame = frame + startsAt;
	const start = getPlaybackPosition(playbackRate, startsAt);
	if (loopDuration === null || !Number.isFinite(loopDuration)) {
		const position = getPlaybackPosition(playbackRate, callbackFrame) - start;
		return {position, sourceFrame: position, callbackFrame};
	}

	if (loopDuration <= 0) {
		throw new Error('Cannot loop over an empty range.');
	}

	if (typeof playbackRate === 'number') {
		const position = frame * playbackRate;
		const wrapped = loopRemainder(position, loopDuration);
		return {
			position,
			sourceFrame: wrapped,
			callbackFrame:
				behavior === 'extend'
					? callbackFrame
					: Math.max(0, Math.min(callbackFrame, wrapped / playbackRate)),
		};
	}

	if (behavior === 'extend') {
		const position = getPlaybackPosition(playbackRate, callbackFrame) - start;
		return {
			position,
			sourceFrame: loopRemainder(position, loopDuration),
			callbackFrame,
		};
	}

	// A negative offset can clip away several complete passes. The visible
	// part of the first cycle starts its callback at zero, but keeps its phase.
	const skipped = Math.max(0, Math.floor(-start / loopDuration));
	const firstEnd =
		getPlaybackDuration(
			playbackRate,
			(skipped + 1) * loopDuration + start,
			Math.max(0, callbackFrame),
		) - startsAt;
	if (frame < firstEnd) {
		const position = getPlaybackPosition(playbackRate, callbackFrame) - start;
		return {
			position,
			sourceFrame: loopRemainder(position, loopDuration),
			callbackFrame: Math.max(0, callbackFrame),
		};
	}

	const elapsed = frame - firstEnd;
	const period = getPlaybackDuration(playbackRate, loopDuration, elapsed);
	const local = Number.isFinite(period)
		? loopRemainder(elapsed, period)
		: elapsed;
	const iteration = Number.isFinite(period)
		? 1 + Math.round((elapsed - local) / period)
		: 1;
	const sourceFrame = getPlaybackPosition(playbackRate, local);
	return {
		position: (skipped + iteration) * loopDuration + sourceFrame,
		sourceFrame,
		callbackFrame: local,
	};
};
