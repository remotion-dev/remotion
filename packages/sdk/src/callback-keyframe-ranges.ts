import type {
	CanUpdateSequencePropStatus,
	CanUpdateSequencePropStatusStatic,
	TSequence,
} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';

type FrameRange = {from: number; end: number; source: number; rate: number};
type CallbackRange = FrameRange & {clockSegment: number};
export type CallbackKeyframeRanges = () => readonly CallbackRange[];

export const getCallbackTiming = (
	value: CanUpdateSequencePropStatus | TSequence | null,
): CallbackKeyframeRanges | null =>
	value && 'callbackKeyframeRanges' in value
		? (value.callbackKeyframeRanges as CallbackKeyframeRanges)
		: null;

// A frame callback provides its own local clock, so adding the first point
// does not need the outer useCurrentFrame() that canKeyframe guards.
export const getStaticCallbackStatus = (
	status: CanUpdateSequencePropStatusStatic,
	timing: CallbackKeyframeRanges,
) => {
	const {canKeyframe: _canKeyframe, ...rest} = status;
	return {...rest, callbackKeyframeRanges: timing};
};

// A parent may visit the same child more than once or change speed while
// the child is visible. Keep each affine portion of the clock, and preserve
// the first visible local frame across speed changes within an occurrence.
type Window = FrameRange & {
	first: number;
	iteration: number;
	loopDuration: number;
};

const isContinuous = (last: FrameRange, next: FrameRange) => {
	const distance = (next.from - last.from) * last.rate;
	const expected = last.source + distance;
	const tolerance = Number.EPSILON * 8;
	return (
		Math.abs(last.end - next.from) <=
			tolerance * Math.max(1, Math.abs(last.end)) &&
		(last.rate === 0 || last.source < next.source) &&
		Math.abs(expected - next.source) <=
			tolerance *
				Math.max(1, Math.abs(expected), Math.abs(next.from * last.rate))
	);
};

const appendRange = <T extends FrameRange>(ranges: T[], next: T) => {
	const last = ranges.at(-1);
	if (last && last.rate === next.rate && isContinuous(last, next)) {
		last.end = next.end;
	} else {
		ranges.push(next);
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
	const callbacks: CallbackRange[] = [];
	const appendCallback = (range: FrameRange) => {
		// A rate change splits the mapping, but easing continues until the
		// callback clock jumps or the layer disappears.
		const previous = callbacks.at(-1);
		const clockSegment =
			previous && isContinuous(previous, range)
				? previous.clockSegment
				: callbacks.length;
		appendRange(callbacks, {...range, clockSegment});
	};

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
				appendCallback({from, end, source: callbackFrame, rate: 0});
				continue;
			}

			const segments = NoReactInternals.getPlaybackSegments({
				parent: {from, end, source: offset, rate: parent.rate},
				playbackRate: rate,
				startsAt,
				behavior,
				loopDuration: loop ? sourceLength : null,
				clock: isLeaf
					? waveformOrigin === null
						? 'callback'
						: 'media'
					: 'sequence',
			});
			for (const part of segments) {
				if (isLeaf) {
					appendCallback({
						from: part.from,
						end: part.end,
						source: part.callbackFrame,
						rate: parent.rate,
					});
					if (waveformOrigin !== null) {
						appendRange(waveform, {
							from: part.from - waveformOrigin,
							end: part.end - waveformOrigin,
							source: part.position,
							rate: part.rate,
						});
					}

					continue;
				}

				const firstPosition = NoReactInternals.getPlaybackPosition(
					rate,
					Math.min(first, period),
				);
				next.push({
					from: part.from,
					end: part.end,
					rate: part.rate,
					source: trim + part.sourceFrame,
					first: trim + (part.iteration === 0 ? firstPosition : 0),
					iteration: loop ? part.iteration : parent.iteration,
					loopDuration: loop
						? sourceLength
						: NoReactInternals.getPlaybackPosition(rate, parent.loopDuration),
				});
			}
		}

		windows = next;
	}

	return {callbacks, waveform};
};
