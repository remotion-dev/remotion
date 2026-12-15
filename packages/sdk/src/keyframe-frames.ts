import type {
	CanUpdateSequencePropStatus,
	CanUpdateSequencePropStatusKeyframed,
	CanUpdateSequencePropStatusStatic,
} from 'remotion';
import {
	getCallbackTiming,
	type CallbackKeyframeRanges,
} from './callback-keyframe-ranges';

export const getKeyframePlaybackRate = (
	propStatus: CanUpdateSequencePropStatus | null | undefined,
	keyframePlaybackRate: number,
): number =>
	keyframePlaybackRate *
	(propStatus && propStatus.status !== 'computed'
		? (propStatus.keyframePlaybackRateAdjustment ?? 1)
		: 1);

export const getKeyframeLocalFrame = (
	sourceFrame: number,
	propStatus: CanUpdateSequencePropStatus,
): number =>
	propStatus.status === 'computed'
		? sourceFrame
		: (sourceFrame + (propStatus.keyframeDisplayOffsetAdjustment ?? 0)) /
			(propStatus.keyframePlaybackRateAdjustment ?? 1);

// Keep display-clock inputs until the edited property is known, so resolving its
// original source keyframe accounts for rounding introduced by the full offset.
export type KeyframeSourceFrame =
	| number
	| {
			readonly displayFrame: number;
			readonly keyframeDisplayOffset: number;
			readonly keyframePlaybackRate: number;
	  };

const snapToSourceFrame = (
	sourceFrame: number,
	propStatus: CanUpdateSequencePropStatus | null,
	scale: number,
) => {
	if (propStatus?.status !== 'keyframed') return sourceFrame;
	// Converting a displayed keyframe back to source frames may introduce rounding
	// error. Resolve its original frame so edits keep the existing keyframe identity,
	// including when source keyframes themselves have fractional frames.
	const tolerance = Number.EPSILON * scale * 8;
	let closestFrame = sourceFrame;
	let closestDistance = Infinity;
	for (const keyframe of propStatus.keyframes) {
		const distance = Math.abs(keyframe.frame - sourceFrame);
		if (distance <= tolerance && distance < closestDistance) {
			closestFrame = keyframe.frame;
			closestDistance = distance;
		}
	}

	return closestFrame;
};

export const getCallbackKeyframeAtDisplayFrame = (
	displayFrame: number,
	ranges: ReturnType<CallbackKeyframeRanges>,
	propStatus:
		| CanUpdateSequencePropStatusKeyframed
		| CanUpdateSequencePropStatusStatic,
) => {
	const displayTolerance =
		Number.EPSILON * Math.max(1, Math.abs(displayFrame)) * 4;
	let low = 0;
	let high = ranges.length;
	while (low < high) {
		const mid = Math.floor((low + high) / 2);
		const {from, end} = ranges[mid];
		if (displayFrame + Math.min(displayTolerance, (end - from) / 2) < end)
			high = mid;
		else low = mid + 1;
	}

	const segment = ranges[low];
	if (
		!segment ||
		displayFrame +
			Math.min(displayTolerance, (segment.end - segment.from) / 2) <
			segment.from
	)
		return null;
	const source = segment.source + (displayFrame - segment.from) * segment.rate;
	const frame = snapToSourceFrame(
		source,
		propStatus,
		Math.max(
			1,
			Math.abs(displayFrame),
			Math.abs(segment.from),
			Math.abs(source),
		) * Math.max(1, segment.rate),
	);
	return {frame, segment};
};

export const getCallbackKeyframeDisplayFrame = (
	segment: ReturnType<CallbackKeyframeRanges>[number],
	sourceFrame: number,
) => {
	if (segment.rate === 0)
		return sourceFrame === segment.source ? segment.from : null;

	// Check both ends in source frames. Dividing first magnifies rounding at a
	// slow-to-fast transition and can place a boundary keyframe in both spans.
	const length = (segment.end - segment.from) * segment.rate;
	const offset = sourceFrame - segment.source;
	const tolerance = Math.min(
		Number.EPSILON *
			8 *
			Math.max(
				1,
				Math.abs(sourceFrame),
				Math.abs(segment.source),
				Math.abs(segment.from) * segment.rate,
			),
		length / 2,
	);
	if (offset < -tolerance || offset + tolerance >= length) return null;
	if (Math.abs(offset) <= tolerance) return segment.from;
	return segment.from + offset / segment.rate;
};

export const getKeyframeSourceFrame = ({
	displayFrame,
	keyframeDisplayOffset,
	keyframePlaybackRate,
	propStatus,
}: {
	displayFrame: number;
	keyframeDisplayOffset: number;
	keyframePlaybackRate: number;
	propStatus: CanUpdateSequencePropStatus | null;
}): number => {
	if (propStatus && propStatus.status !== 'computed') {
		const timing = getCallbackTiming(propStatus);
		if (timing)
			return (
				getCallbackKeyframeAtDisplayFrame(displayFrame, timing(), propStatus)
					?.frame ?? NaN
			);
	}

	const playbackRate = getKeyframePlaybackRate(
		propStatus,
		keyframePlaybackRate,
	);
	const sourceFrame = (displayFrame - keyframeDisplayOffset) * playbackRate;
	return snapToSourceFrame(
		sourceFrame,
		propStatus,
		Math.max(1, Math.abs(displayFrame), Math.abs(keyframeDisplayOffset)) *
			playbackRate,
	);
};

export const resolveKeyframeSourceFrame = (
	sourceFrame: KeyframeSourceFrame,
	propStatus: CanUpdateSequencePropStatus | null,
): number => {
	return typeof sourceFrame === 'number'
		? snapToSourceFrame(
				sourceFrame,
				propStatus,
				Math.max(1, Math.abs(sourceFrame)),
			)
		: getKeyframeSourceFrame({...sourceFrame, propStatus});
};

export const getKeyframeDisplayOffset = ({
	propStatus,
	keyframeDisplayOffset,
	keyframePlaybackRate,
}: {
	propStatus: CanUpdateSequencePropStatus | null | undefined;
	keyframeDisplayOffset: number;
	keyframePlaybackRate: number;
}): number => {
	return (
		keyframeDisplayOffset +
		(propStatus?.status === 'keyframed' || propStatus?.status === 'static'
			? propStatus.keyframeDisplayOffsetAdjustment === null
				? 0
				: propStatus.keyframeDisplayOffsetAdjustment /
					getKeyframePlaybackRate(propStatus, keyframePlaybackRate)
			: 0)
	);
};

export const getTimelineKeyframes = (
	propStatus: CanUpdateSequencePropStatus | null | undefined,
	keyframeDisplayOffset = 0,
	keyframePlaybackRate = 1,
): {frame: number; value: unknown}[] => {
	if (!propStatus) {
		return [];
	}

	if (propStatus.status !== 'keyframed') {
		return [];
	}

	const {keyframes} = propStatus;
	const timing = getCallbackTiming(propStatus);
	if (timing) {
		const projected: {
			frame: number;
			value: unknown;
			clockSegment: number;
			sourceIndex: number;
		}[] = [];
		let sourceIndex = 0;
		let previousClock = -1;
		// Both lists are sorted within a pass. Advance each cursor once, even
		// when the parent changes rate on every frame.
		for (const segment of timing()) {
			if (previousClock !== segment.clockSegment) {
				sourceIndex = 0;
				previousClock = segment.clockSegment;
			}

			while (sourceIndex < keyframes.length) {
				const point = keyframes[sourceIndex];
				const frame = getCallbackKeyframeDisplayFrame(segment, point.frame);
				if (frame === null && point.frame > segment.source) break;
				if (frame !== null)
					projected.push({
						frame,
						value: point.value,
						clockSegment: segment.clockSegment,
						sourceIndex,
					});
				sourceIndex++;
			}
		}

		return projected;
	}

	const playbackRate = getKeyframePlaybackRate(
		propStatus,
		keyframePlaybackRate,
	);
	const resolvedKeyframeDisplayOffset = getKeyframeDisplayOffset({
		propStatus,
		keyframeDisplayOffset,
		keyframePlaybackRate,
	});
	if (resolvedKeyframeDisplayOffset === 0 && playbackRate === 1) {
		return keyframes;
	}

	return keyframes.map((keyframe) => ({
		...keyframe,
		frame: keyframe.frame / playbackRate + resolvedKeyframeDisplayOffset,
	}));
};
