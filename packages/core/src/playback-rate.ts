export type PlaybackRate = number | ((frame: number) => number);

// The keys are the callbacks themselves. Two closures with identical source can
// capture different props. Keeping the unlooped prefix also lets repeat reuse it.
const playbackCache = new WeakMap<
	(frame: number) => number,
	{prefix: number[]; rates: number[]; roundingError: number}
>();

const getPlaybackCache = (
	rate: (frame: number) => number,
	untilFrame: number,
	untilPosition: number,
) => {
	let cache = playbackCache.get(rate);
	if (!cache) {
		cache = {prefix: [0], rates: [], roundingError: 0};
		playbackCache.set(rate, cache);
	}

	const {prefix} = cache;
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

		// Kahan summation keeps a long ramp from drifting across a loop
		// boundary. Carry the correction across seeks as the prefix grows.
		const step = value - cache.roundingError;
		const next = prefix[frame] + step;
		if (!Number.isFinite(next) || next <= prefix[frame]) {
			throw new RangeError(
				`The playbackRate callback cannot advance the source position at frame ${frame}.`,
			);
		}

		cache.roundingError = next - prefix[frame] - step;
		// Subtracting adjacent positions can turn a constant decimal rate
		// into tiny speed changes and split a single audio resampling window.
		cache.rates.push(value);
		prefix.push(next);
	}

	return cache;
};

export const getPlaybackRateAtFrame = (rate: PlaybackRate, index: number) =>
	typeof rate === 'number'
		? rate
		: getPlaybackCache(rate, index + 1, Infinity).rates[index];

const loopTolerance = (frame: number, offset: number) =>
	Number.EPSILON * Math.max(1, Math.abs(frame), Math.abs(offset)) * 8;

// Subtracting earlier passes can leave an integer frame just below its
// boundary. A step in a pitch or volume callback would then play a frame late.
const snapFrame = (frame: number, tolerance: number) => {
	const nearest = Math.round(frame);
	if (Math.abs(frame - nearest) > tolerance) return frame;
	return nearest === 0 ? 0 : nearest;
};

const snapCallbackFrame = (frame: number, elapsed: number) =>
	snapFrame(frame, loopTolerance(frame, elapsed));

const loopRemainder = (value: number, period: number, tolerance: number) => {
	const remainder = value % period;
	return Math.abs(period - remainder) < tolerance
		? 0
		: snapFrame(remainder, tolerance);
};

const samplePosition = (
	rate: PlaybackRate,
	frame: number,
	elapsed: number,
): number => {
	if (typeof rate === 'number') return frame * rate;
	if (frame === 0) return 0;
	if (!Number.isFinite(frame)) return frame;

	const index = Math.max(0, Math.floor(frame));
	const {prefix, rates} = getPlaybackCache(
		rate,
		Math.max(1, Math.ceil(frame)),
		Infinity,
	);
	if (index === frame) return prefix[index];

	// A frame inside a repeated pass can be much smaller than the
	// elapsed time it came from. Scale its precision by this interval's
	// speed so reciprocal parent and child rates land on whole frames.
	const value = prefix[index] + (frame - index) * rates[index];
	return snapFrame(value, loopTolerance(value, elapsed * rates[index]));
};

export const getPlaybackPosition = (rate: PlaybackRate, frame: number) =>
	samplePosition(rate, frame, frame);

// Invert the same piecewise linear clock. A positive curve need never reach a
// particular distance, so only search within the available parent window.
const getFrameAtPosition = (
	rate: PlaybackRate,
	position: number,
	sourceAtZero: number,
	maxFrames: number | (() => number),
): number => {
	const distance = position - sourceAtZero;
	if (typeof rate === 'number') return distance / rate;
	if (distance === 0 || !Number.isFinite(distance)) return distance;
	// A clip can start many loops before its first visible frame. Subtracting
	// that offset loses precision even when the remaining distance is small.
	const tolerance =
		Number.EPSILON * Math.max(Math.abs(position), Math.abs(sourceAtZero)) * 8;
	if (Math.abs(distance) <= tolerance) return 0;
	if (distance < 0) return distance / getPlaybackPosition(rate, 1);
	const target = distance - tolerance;
	// Nested sequences often only need to invert a point already reached.
	// Reading their parent's entire length here would eagerly run its ramp.
	const cached = playbackCache.get(rate)?.prefix;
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

	const {prefix, rates} = getPlaybackCache(rate, limit, target);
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
			: left + (distance - prefix[left]) / rates[left];
	if (frame <= limit) return frame;
	return frame - limit <= Number.EPSILON * frame * 8 ? limit : Infinity;
};

export const getPlaybackDuration = (
	rate: PlaybackRate,
	distance: number,
	maxFrames: number | (() => number),
) => getFrameAtPosition(rate, distance, 0, maxFrames);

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
	const callbackFrame = snapCallbackFrame(frame + startsAt, frame);
	const start = getPlaybackPosition(
		playbackRate,
		snapCallbackFrame(startsAt, 0),
	);
	if (loopDuration === null || !Number.isFinite(loopDuration)) {
		const position = getPlaybackPosition(playbackRate, callbackFrame) - start;
		return {position, sourceFrame: position, callbackFrame};
	}

	if (loopDuration <= 0) {
		throw new Error('Cannot loop over an empty range.');
	}

	if (typeof playbackRate === 'number') {
		const position = frame * playbackRate;
		const wrapped = loopRemainder(
			position,
			loopDuration,
			loopTolerance(position, start),
		);
		return {
			position,
			sourceFrame: wrapped,
			callbackFrame:
				behavior === 'extend'
					? callbackFrame
					: Math.max(
							0,
							Math.min(
								callbackFrame,
								snapCallbackFrame(wrapped / playbackRate, frame),
							),
						),
		};
	}

	if (behavior === 'extend') {
		const position = getPlaybackPosition(playbackRate, callbackFrame) - start;
		// Converting a fractional reset back to an absolute callback time
		// can lose precision. Scale the error by the speed on this interval.
		// Integer seeks need only the prefix, never the next rate.
		let tolerance = loopTolerance(position, start);
		if (Number.isFinite(callbackFrame) && !Number.isInteger(callbackFrame)) {
			const index = Math.max(0, Math.floor(callbackFrame));
			const rate = getPlaybackRateAtFrame(playbackRate, index);
			tolerance = Math.max(
				tolerance,
				loopTolerance(callbackFrame, frame) * rate,
			);
		}

		return {
			position,
			sourceFrame: loopRemainder(position, loopDuration, tolerance),
			callbackFrame,
		};
	}

	// A negative offset can leave a partial pass before the first full loop.
	// Its callback starts at zero, but the source keeps its phase.
	const firstFullPass = Math.max(0, Math.ceil(-start / loopDuration));
	const repeatFrom = getFrameAtPosition(
		playbackRate,
		firstFullPass * loopDuration,
		-start,
		Math.max(0, Math.ceil(callbackFrame)),
	);
	const elapsed = callbackFrame - repeatFrom;
	if (elapsed < -loopTolerance(frame, startsAt)) {
		const position = getPlaybackPosition(playbackRate, callbackFrame) - start;
		return {
			position,
			sourceFrame: loopRemainder(
				position,
				loopDuration,
				loopTolerance(position, start),
			),
			callbackFrame: Math.max(0, callbackFrame),
		};
	}

	// A fractional seek already samples the rate through the next integer.
	// Invert that whole interval so a reset rounded just past the seek is visible.
	const sinceReset = snapCallbackFrame(elapsed, frame);
	const period = getPlaybackDuration(
		playbackRate,
		loopDuration,
		Math.ceil(sinceReset),
	);
	const local = Number.isFinite(period)
		? loopRemainder(sinceReset, period, loopTolerance(sinceReset, frame))
		: sinceReset;
	const iteration = Number.isFinite(period)
		? Math.round((sinceReset - local) / period)
		: 0;
	const sourceFrame = samplePosition(playbackRate, local, frame);
	return {
		position: (firstFullPass + iteration) * loopDuration + sourceFrame,
		sourceFrame,
		callbackFrame: local,
	};
};

export const getLoopIteration = (
	{position, sourceFrame}: ReturnType<typeof getPlaybackState>,
	duration: number,
) => Math.round((position - sourceFrame) / duration);

type FrameRange = {from: number; end: number; source: number; rate: number};

// Walk each affine part in local input frames. A round trip through absolute
// time can put an exact boundary back in the previous interval. Only convert
// to composition frames when emitting a range.
export const getPlaybackSegments = ({
	parent,
	playbackRate,
	startsAt,
	loopDuration,
	behavior,
	clock,
}: {
	parent: FrameRange;
	playbackRate: PlaybackRate;
	startsAt: number;
	loopDuration: number | null;
	behavior: 'repeat' | 'extend';
	clock: 'sequence' | 'media' | 'pitch' | 'callback';
}) => {
	const segments: (ReturnType<typeof getPlaybackState> & {
		from: number;
		end: number;
		rate: number;
		iteration: number;
	})[] = [];
	const limit = parent.source + (parent.end - parent.from) * parent.rate;
	let input = parent.source;
	let cursor = parent.from;
	while (input < limit) {
		const state = getPlaybackState({
			playbackRate,
			frame: input,
			startsAt,
			loopDuration,
			behavior,
		});
		const {sourceFrame, callbackFrame} = state;
		const iteration =
			loopDuration !== null && Number.isFinite(loopDuration)
				? getLoopIteration(state, loopDuration)
				: 0;
		const index = Math.max(0, Math.floor(callbackFrame));

		// A callback's input clock only splits at resets. The source can
		// change speed or pitch at each local frame, even when a fast parent
		// visits several of them within one output frame.
		let next = limit;
		let {rate} = parent;
		if (clock !== 'callback') {
			if (clock === 'pitch' || typeof playbackRate === 'function') {
				next = Math.min(next, input + (index + 1 - callbackFrame));
			}

			rate *= getPlaybackRateAtFrame(playbackRate, index);
		}

		// The timeline needs all source resets, even when callbacks continue.
		// A media decoder can cross them unless its callback also repeats.
		if (
			loopDuration !== null &&
			Number.isFinite(loopDuration) &&
			(clock === 'sequence' || clock === 'callback' || behavior === 'repeat')
		) {
			const start = getPlaybackPosition(
				playbackRate,
				snapCallbackFrame(startsAt, 0),
			);
			const max = clock === 'callback' ? limit + startsAt : index + 1;
			const reset =
				typeof playbackRate === 'number'
					? (loopDuration - sourceFrame) / playbackRate
					: behavior === 'repeat' &&
						  iteration >= Math.ceil(-start / loopDuration)
						? getPlaybackDuration(playbackRate, loopDuration, max) -
							callbackFrame
						: getFrameAtPosition(
								playbackRate,
								(iteration + 1) * loopDuration,
								-start,
								max,
							) -
							startsAt -
							input;
			next = Math.min(next, input + reset);
		}

		if (next <= input) break;
		const end =
			next === limit
				? parent.end
				: Math.min(
						parent.end,
						parent.from + (next - parent.source) / parent.rate,
					);
		input = next;
		if (end <= cursor) continue;
		segments.push({...state, from: cursor, end, rate, iteration});
		cursor = end;
	}

	return segments;
};

export type FrameMapping = {
	readonly toLocal: (compositionFrame: number) => number;
	readonly toComposition: (localFrame: number) => number;
	readonly ranges: (from: number, end: number) => FrameRange[];
};

// React mounts the current pass. Studio maps the full lifetime of a layer,
// with the inverse selecting its first occurrence. The fast path for constant
// rates remains a single multiplication in useCurrentFrame.
export const createFrameMapping = ({
	parent,
	parentOrigin,
	parentRate,
	from,
	trimBefore,
	playbackRate,
	maxFrames,
	loop,
}: {
	parent: FrameMapping | null;
	parentOrigin: number;
	parentRate: number;
	from: number;
	trimBefore: number;
	playbackRate: PlaybackRate;
	maxFrames: number | (() => number);
	loop: {
		duration: number;
		behavior: 'repeat' | 'extend';
		iteration: number | null;
	} | null;
}): FrameMapping | null => {
	if (typeof playbackRate === 'number' && !parent && !loop) return null;
	// A mounted pass needs an inverse anchored at that pass. For the
	// complete timeline each pass instead maps back to the same source.
	const pass = loop?.iteration ?? null;
	const localFrame = (source: number, iteration: number) =>
		trimBefore +
		source +
		(loop && pass !== null ? (iteration - pass) * loop.duration : 0);

	const project = (local: number) => {
		const input = snapCallbackFrame(local - from, local);
		if (!loop) return trimBefore + samplePosition(playbackRate, input, local);
		const state = getPlaybackState({
			playbackRate,
			frame: input,
			startsAt: 0,
			behavior: loop.behavior,
			loopDuration: input < 0 ? null : loop.duration,
		});
		return localFrame(
			state.sourceFrame,
			getLoopIteration(state, loop.duration),
		);
	};

	return {
		toLocal: (frame) => {
			const local = parent
				? parent.toLocal(frame)
				: (frame - parentOrigin) * parentRate;
			return project(local);
		},
		toComposition: (frame) => {
			const offset = loop && pass !== null ? pass * loop.duration : 0;
			const local =
				from +
				getPlaybackDuration(
					playbackRate,
					frame - trimBefore + offset,
					maxFrames,
				);
			return parent
				? parent.toComposition(local)
				: parentOrigin + local / parentRate;
		},
		ranges: (begin, end) => {
			const upstream = parent?.ranges(begin, end) ?? [
				{
					from: begin,
					end,
					source: (begin - parentOrigin) * parentRate,
					rate: parentRate,
				},
			];
			const ranges: FrameRange[] = [];
			for (const range of upstream) {
				const segments = getPlaybackSegments({
					parent: {...range, source: range.source - from},
					playbackRate,
					startsAt: 0,
					behavior: loop?.behavior ?? 'repeat',
					loopDuration: loop?.duration ?? null,
					clock: 'sequence',
				});
				for (const part of segments) {
					ranges.push({
						from: part.from,
						end: part.end,
						source: localFrame(part.sourceFrame, part.iteration),
						rate: part.rate,
					});
				}
			}

			return ranges;
		},
	};
};
