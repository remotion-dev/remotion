import type {TSequence} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';

type FrameRange = {from: number; end: number; source: number; rate: number};
export type CallbackKeyframeRanges = () => readonly FrameRange[];

export const getTrackCallbackKeyframeRanges = (
	sequence: TSequence,
): CallbackKeyframeRanges | null =>
	'callbackKeyframeRanges' in sequence
		? (sequence.callbackKeyframeRanges as CallbackKeyframeRanges)
		: null;

// A parent may visit the same child more than once or change speed while
// the child is visible. Keep each affine portion of the clock, and preserve
// the first visible local frame across speed changes within an occurrence.
type Window = FrameRange & {
	first: number;
	iteration: number;
	loopDuration: number;
};

const appendRange = (
	ranges: FrameRange[],
	{from, end, source, rate}: FrameRange,
) => {
	const last = ranges.at(-1);
	if (
		last &&
		last.end === from &&
		last.rate === rate &&
		Math.abs(last.source + (from - last.from) * rate - source) < 1e-9
	) {
		last.end = end;
	} else {
		ranges.push({from, end, source, rate});
	}
};

export const getTimelineRanges = (
	leaf: TSequence,
	sequencesById: ReadonlyMap<string, TSequence>,
	waveformOrigin: number | null,
) => {
	const ancestors = [leaf];
	let parentId = leaf.parent;
	while (parentId !== null) {
		const parent = sequencesById.get(parentId);
		if (!parent) break;
		ancestors.push(parent);
		parentId = parent.parent;
	}

	ancestors.reverse();
	const media = leaf.type === 'audio' || leaf.type === 'video' ? leaf : null;
	const callbacks: FrameRange[] = [];
	const waveform: FrameRange[] = [];
	let windows: Window[] = [
		{
			from: 0,
			end: Infinity,
			rate: 1,
			source: 0,
			first: 0,
			iteration: 0,
			loopDuration: 0,
		},
	];
	for (const sequence of ancestors) {
		const isLeaf = sequence.id === leaf.id;
		const loop = sequence.loopDisplay;
		const curve = sequence.playbackRateCurve;
		const behavior =
			isLeaf && media
				? media.loopVolumeCurveBehavior
				: (curve?.behavior ?? 'repeat');
		const rate =
			curve?.rate ??
			(isLeaf && media ? media.playbackRate : sequence.sequencePlaybackRate);
		const start = sequence.from + (loop?.startOffset ?? 0);
		const duration = loop
			? loop.durationInFrames * loop.numberOfTimes
			: sequence.duration;
		const period = loop?.durationInFrames ?? Infinity;
		const sourceLength = NoReactInternals.getPlaybackPosition(rate, period);
		const trim = sequence.trimBefore ?? 0;
		const next: Window[] = [];
		for (const parent of windows) {
			const origin = parent.from + (start - parent.source) / parent.rate;
			const from = Math.max(parent.from, origin);
			const end = Math.min(parent.end, origin + duration / parent.rate);
			if (end <= from) continue;
			const offset = Math.max(
				0,
				parent.source + (from - parent.from) * parent.rate - start,
			);
			const first = Math.max(0, parent.first - start);
			const startsAt =
				isLeaf && media
					? -first +
						(behavior === 'extend' ? parent.iteration * parent.loopDuration : 0)
					: 0;
			if (isLeaf && media && media.frozenMediaFrame !== null) {
				const frozen =
					media.getCurrentFrame?.() ??
					(media.frozenMediaFrame - (media.mediaFrameAtSequenceZero ?? 0)) /
						media.playbackRate;
				const {callbackFrame} = NoReactInternals.getPlaybackState({
					playbackRate: rate,
					frame: frozen,
					startsAt,
					loopDuration: loop ? sourceLength : null,
					behavior,
				});
				callbacks.push({from, end, source: callbackFrame, rate: 0});
				continue;
			}

			// Walk in the parent's local frames. Projecting a boundary out
			// to composition time and back can round it to the previous pass.
			const limit = offset + (end - from) * parent.rate;
			let input = offset;
			let cursor = from;
			while (input < limit) {
				const {position, sourceFrame, callbackFrame} =
					NoReactInternals.getPlaybackState({
						playbackRate: rate,
						frame: input,
						startsAt,
						loopDuration: loop ? sourceLength : null,
						behavior,
					});
				const iteration = loop
					? Math.round((position - sourceFrame) / sourceLength)
					: 0;
				// A callback is evaluated *before* its own speed is applied. Its
				// keyframes only split at a reset, never at its own rate changes.
				let nextInput = limit;
				if (loop && (!isLeaf || behavior === 'repeat')) {
					const initialDistance = NoReactInternals.getPlaybackPosition(
						rate,
						startsAt,
					);
					const boundary =
						typeof rate === 'number'
							? (sourceLength - sourceFrame) / rate
							: behavior === 'repeat' &&
								  iteration > Math.floor(-initialDistance / sourceLength)
								? period - callbackFrame
								: NoReactInternals.getPlaybackDuration(
										rate,
										(iteration + 1) * sourceLength + initialDistance,
										duration + startsAt,
									) -
									startsAt -
									input;
					nextInput = Math.min(nextInput, input + boundary);
				}

				// A leaf's callback clock continues across changes of its own
				// speed. Its source clock, like a parent's, splits at each change.
				const projectSource = !isLeaf || waveformOrigin !== null;
				const tolerance =
					Number.EPSILON * Math.max(1, Math.abs(callbackFrame), input) * 8;
				const index = Math.max(0, Math.floor(callbackFrame + tolerance));
				if (projectSource && curve) {
					nextInput = Math.min(nextInput, input + (index + 1 - callbackFrame));
				}

				if (nextInput <= input) break;
				const until =
					nextInput === limit
						? end
						: Math.min(end, from + (nextInput - offset) / parent.rate);
				input = nextInput;
				if (until <= cursor) continue;
				if (isLeaf) {
					appendRange(callbacks, {
						from: cursor,
						end: until,
						source: callbackFrame,
						rate: parent.rate,
					});
				}

				if (projectSource) {
					const localRate =
						typeof rate === 'number'
							? rate
							: NoReactInternals.getPlaybackPosition(rate, index + 1) -
								NoReactInternals.getPlaybackPosition(rate, index);
					const effectiveRate = localRate * parent.rate;
					if (isLeaf && waveformOrigin !== null) {
						appendRange(waveform, {
							from: cursor - waveformOrigin,
							end: until - waveformOrigin,
							source: position,
							rate: effectiveRate,
						});
					} else {
						const firstPosition = NoReactInternals.getPlaybackPosition(
							rate,
							Math.min(first, period),
						);
						next.push({
							from: cursor,
							end: until,
							rate: effectiveRate,
							source: trim + sourceFrame,
							first: trim + (iteration === 0 ? firstPosition : 0),
							iteration: loop ? iteration : parent.iteration,
							loopDuration: loop
								? sourceLength
								: NoReactInternals.getPlaybackPosition(
										rate,
										parent.loopDuration,
									),
						});
					}
				}

				cursor = until;
			}
		}

		windows = next;
	}

	return {callbacks, waveform};
};
