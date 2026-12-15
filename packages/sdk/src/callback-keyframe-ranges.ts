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

export const getCallbackKeyframeRanges = (
	leaf: TSequence,
	sequencesById: ReadonlyMap<string, TSequence>,
): FrameRange[] => {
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
	const ranges: FrameRange[] = [];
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
				ranges.push({from, end, source: callbackFrame, rate: 0});
				continue;
			}

			let cursor = from;
			while (cursor < end) {
				const input = offset + (cursor - from) * parent.rate;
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
				let until = end;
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
					until = Math.min(until, cursor + boundary / parent.rate);
				}

				if (isLeaf) {
					const last = ranges.at(-1);
					if (
						last &&
						last.end === cursor &&
						last.rate === parent.rate &&
						Math.abs(
							last.source + (cursor - last.from) * last.rate - callbackFrame,
						) < 1e-9
					) {
						last.end = until;
					} else {
						ranges.push({
							from: cursor,
							end: until,
							source: callbackFrame,
							rate: parent.rate,
						});
					}
				} else {
					if (curve) {
						const remaining = Math.floor(callbackFrame) + 1 - callbackFrame;
						until = Math.min(until, cursor + remaining / parent.rate);
					}

					if (until <= cursor) break;
					const localRate =
						typeof rate === 'number'
							? rate
							: NoReactInternals.getPlaybackPosition(
									rate,
									Math.floor(callbackFrame) + 1,
								) -
								NoReactInternals.getPlaybackPosition(
									rate,
									Math.floor(callbackFrame),
								);
					const firstPosition = NoReactInternals.getPlaybackPosition(
						rate,
						Math.min(first, period),
					);
					const effectiveRate = localRate * parent.rate;
					next.push({
						from: cursor,
						end: until,
						rate: effectiveRate,
						source: trim + sourceFrame,
						first: trim + (iteration === 0 ? firstPosition : 0),
						iteration: loop ? iteration : parent.iteration,
						loopDuration: loop
							? sourceLength
							: NoReactInternals.getPlaybackPosition(rate, parent.loopDuration),
					});
				}

				if (until <= cursor) break;
				cursor = until;
			}
		}

		windows = next;
	}

	return ranges;
};
