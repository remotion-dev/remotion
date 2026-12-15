import type {
	CanUpdateSequencePropStatus,
	CanUpdateSequencePropStatusStatic,
	TSequence,
} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';

type FrameRange = {from: number; end: number; source: number; rate: number};
type KeyframeRange = FrameRange & {clockSegment: number};
export type KeyframeRanges = () => readonly KeyframeRange[];

export type LayerKeyframeTiming = {
	readonly callback: KeyframeRanges;
	readonly expression: KeyframeRanges | null;
};

export const getLayerKeyframeTiming = (
	sequence: TSequence | {readonly keyframeTiming: LayerKeyframeTiming} | null,
): LayerKeyframeTiming | null =>
	sequence && 'keyframeTiming' in sequence ? sequence.keyframeTiming : null;

export const getKeyframeRanges = (
	status:
		| CanUpdateSequencePropStatus
		| {readonly keyframeRanges: KeyframeRanges}
		| null,
): KeyframeRanges | null =>
	status && 'keyframeRanges' in status ? status.keyframeRanges : null;

// A frame callback provides its own local clock, so adding the first point
// does not need the outer useCurrentFrame() that canKeyframe guards.
export const getStaticCallbackStatus = (
	status: CanUpdateSequencePropStatusStatic,
	keyframeRanges: KeyframeRanges,
) => {
	const {canKeyframe: _canKeyframe, ...rest} = status;
	return {...rest, keyframeRanges};
};

// A JSX expression sees the enclosing component's frame, before the child
// applies its own offset, speed, trim or loop. The codemod may have found
// additional static timing wrappers between that component and the child.
export const withKeyframeTiming = <
	T extends CanUpdateSequencePropStatus | null,
>(
	status: T,
	timing: LayerKeyframeTiming | null,
): T => {
	if (
		!timing ||
		!status ||
		status.status === 'computed' ||
		getKeyframeRanges(status)
	)
		return status;
	if (
		status.status === 'keyframed' &&
		status.keyframeSyntax === 'frame-callback'
	) {
		return {...status, keyframeRanges: timing.callback};
	}

	const {expression} = timing;
	if (!expression) return status;
	const rate = status.keyframePlaybackRateAdjustment ?? 1;
	const offset = status.keyframeDisplayOffsetAdjustment ?? 0;
	if (rate === 1 && offset === 0)
		return {...status, keyframeRanges: expression};
	const keyframeRanges = () =>
		expression().map((part) => ({
			...part,
			source: part.source * rate - offset,
			rate: part.rate * rate,
		}));
	return {...status, keyframeRanges};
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
	const callbacks: KeyframeRange[] = [];
	const expressions: KeyframeRange[] = [];
	const appendKeyframeRange = (ranges: KeyframeRange[], range: FrameRange) => {
		// A rate change splits the mapping, but easing continues until the
		// local clock jumps or the layer disappears.
		const previous = ranges.at(-1);
		const clockSegment =
			previous && isContinuous(previous, range)
				? previous.clockSegment
				: ranges.length;
		appendRange(ranges, {...range, clockSegment});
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
	const parentHasRamp = ancestors.some(
		(ancestor) => ancestor !== leaf && ancestor.playbackRateCurve,
	);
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
			if (isLeaf && parentHasRamp) {
				appendKeyframeRange(expressions, {
					from: parent.from,
					end: parent.end,
					rate: parent.rate,
					source: parent.source,
				});
			}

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
				appendKeyframeRange(callbacks, {
					from,
					end,
					source: callbackFrame,
					rate: 0,
				});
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
					appendKeyframeRange(callbacks, {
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

	return {callbacks, expressions, waveform};
};
