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
	const {
		canKeyframe: _canKeyframe,
		keyframeUnavailableReason: _keyframeUnavailableReason,
		...rest
	} = status;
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
	// The innermost loop's iteration can stay at zero across parent resets.
	pass: number;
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

type ParentTimeline = {hasRamp: boolean; windows: Window[]};

const getVisibleWindow = (sequence: TSequence, parent: Window) => {
	const loop = sequence.loopDisplay;
	const start = sequence.from + (loop?.startOffset ?? 0);
	const duration = loop
		? loop.durationInFrames * loop.numberOfTimes
		: sequence.duration;
	const origin = parent.from + (start - parent.source) / parent.rate;
	const from = Math.max(parent.from, origin);
	const end = Math.min(parent.end, origin + duration / parent.rate);
	if (end <= from) return null;
	const offset = Math.max(
		0,
		parent.source + (from - parent.from) * parent.rate - start,
	);
	const first = Math.max(0, parent.first - start);
	return {from, end, source: offset, rate: parent.rate, first};
};

const projectTimeline = ({
	sequence,
	parents,
	isLeaf,
	waveformOrigin,
}: {
	sequence: TSequence;
	parents: ParentTimeline;
	isLeaf: boolean;
	waveformOrigin: number | null;
}) => {
	const media =
		isLeaf && (sequence.type === 'audio' || sequence.type === 'video')
			? sequence
			: null;
	const callbacks: KeyframeRange[] = [];
	const expressions: KeyframeRange[] = [];
	const waveform: FrameRange[] = [];
	const loopPasses: {from: number; end: number}[] = [];
	const loop = sequence.loopDisplay;
	const curve = sequence.playbackRateCurve;
	const behavior = media
		? media.loopVolumeCurveBehavior
		: (curve?.behavior ?? 'repeat');
	const rate =
		curve?.rate ?? (media ? media.playbackRate : sequence.sequencePlaybackRate);
	const period = loop?.durationInFrames ?? Infinity;
	const sourceLength = loop?.sourceDurationInFrames ?? null;
	const trim = sequence.trimBefore ?? 0;
	const next: Window[] = [];
	let previousParentPass: number | null = null;
	let previousIteration = 0;
	let pass = 0;
	for (const parent of parents.windows) {
		if (isLeaf && parents.hasRamp) {
			appendRange(expressions, {
				clockSegment: parent.pass,
				from: parent.from,
				end: parent.end,
				rate: parent.rate,
				source: parent.source,
			});
		}

		const visible = getVisibleWindow(sequence, parent);
		if (!visible) continue;
		const {from, end, first} = visible;
		const startsAt = media
			? -first +
				(behavior === 'extend' ? parent.iteration * parent.loopDuration : 0)
			: 0;
		if (media && media.frozenMediaFrame !== null) {
			const frozen =
				media.getCurrentFrame?.() ??
				(media.frozenMediaFrame - (media.mediaFrameAtSequenceZero ?? 0)) /
					media.playbackRate;
			const {callbackFrame} = NoReactInternals.getPlaybackState({
				playbackRate: rate,
				frame: frozen,
				startsAt,
				loopDuration: sourceLength,
				behavior,
			});
			appendRange(callbacks, {
				clockSegment: parent.pass,
				from,
				end,
				source: callbackFrame,
				rate: 0,
			});
			continue;
		}

		const segments = NoReactInternals.getPlaybackSegments({
			parent: visible,
			playbackRate: rate,
			startsAt,
			behavior,
			loopDuration: sourceLength,
			clock: isLeaf && waveformOrigin === null ? 'callback' : 'sequence',
		});
		for (const part of segments) {
			// Wrapped positions can lose precision after many passes. Use
			// the loop iteration to distinguish a reset from a rate change.
			const reset =
				previousParentPass !== null &&
				(previousParentPass !== parent.pass ||
					previousIteration !== part.iteration);
			if (reset) pass++;
			previousParentPass = parent.pass;
			previousIteration = part.iteration;
			if (isLeaf) {
				const lastPass = loopPasses.at(-1);
				if (!lastPass || reset) {
					loopPasses.push({from: part.from, end: part.end});
				} else {
					lastPass.end = part.end;
				}

				const range = {
					from: part.from,
					end: part.end,
					source: part.callbackFrame,
					rate: parent.rate,
				};
				// Extended callbacks may continue across a source reset.
				const previous = callbacks.at(-1);
				const clockSegment =
					previous && (!reset || isContinuous(previous, range))
						? previous.clockSegment
						: callbacks.length;
				appendRange(callbacks, {...range, clockSegment});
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
				pass,
				from: part.from,
				end: part.end,
				rate: part.rate,
				source: trim + part.sourceFrame,
				first: trim + (part.iteration === 0 ? firstPosition : 0),
				iteration: loop ? part.iteration : parent.iteration,
				loopDuration:
					sourceLength ??
					NoReactInternals.getPlaybackPosition(rate, parent.loopDuration),
			});
		}
	}

	return {
		windows: next,
		ranges: {callbacks, expressions, waveform, loopPasses},
	};
};

export type TimelineRanges = ReturnType<typeof projectTimeline>['ranges'];

// Reused tracks can outlive the calculator that built them. Keep their lazy
// ranges scoped to the ancestor chain so they can't retain sibling tracks.
const createParentTimeline = (
	sequence: TSequence,
	parents: ParentTimeline,
): ParentTimeline => {
	let windows: Window[] | null = null;
	return {
		hasRamp: parents.hasRamp || Boolean(sequence.playbackRateCurve),
		get windows() {
			windows ??= projectTimeline({
				sequence,
				parents,
				isLeaf: false,
				waveformOrigin: null,
			}).windows;
			return windows;
		},
	};
};

const createLayerTiming = (
	sequence: TSequence,
	parents: ParentTimeline,
	waveformOrigin: number | null,
) => {
	let ranges: TimelineRanges | null = null;
	const getRanges = () => {
		ranges ??= projectTimeline({
			sequence,
			parents,
			isLeaf: true,
			waveformOrigin,
		}).ranges;
		return ranges;
	};

	return {
		getRanges,
		keyframeTiming: {
			callback: () => getRanges().callbacks,
			expression: parents.hasRamp ? () => getRanges().expressions : null,
		},
	};
};

// Sibling layers share the parent's clock. Cache it only for this sequence
// tree so edits to any ancestor replace all of its descendants' mappings.
export const createTimelineRanges = (
	sequencesById: ReadonlyMap<string, TSequence>,
) => {
	const root: ParentTimeline = {
		hasRamp: false,
		windows: [
			{
				from: 0,
				end: Infinity,
				rate: 1,
				source: 0,
				first: 0,
				pass: 0,
				iteration: 0,
				loopDuration: 0,
			},
		],
	};
	const byId = new Map<string, ParentTimeline>();
	const getParent = (id: string | null): ParentTimeline => {
		if (id === null) return root;
		const cached = byId.get(id);
		if (cached) return cached;
		const sequence = sequencesById.get(id);
		if (!sequence) return root;
		const timeline = createParentTimeline(sequence, getParent(sequence.parent));
		byId.set(id, timeline);
		return timeline;
	};

	return {
		getLastVisibleEnd: (sequence: TSequence) => {
			const {windows} = getParent(sequence.parent);
			for (let i = windows.length - 1; i >= 0; i--) {
				const visible = getVisibleWindow(sequence, windows[i]);
				if (visible) return visible.end;
			}

			return null;
		},
		getLayerTiming: (sequence: TSequence, waveformOrigin: number | null) =>
			createLayerTiming(sequence, getParent(sequence.parent), waveformOrigin),
	};
};
