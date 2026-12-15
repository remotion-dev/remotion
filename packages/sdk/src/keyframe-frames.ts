import type {CanUpdateSequencePropStatus} from 'remotion';
import type {VolumeKeyframeRanges} from './volume-keyframe-ranges';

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
	const playbackRate = getKeyframePlaybackRate(
		propStatus,
		keyframePlaybackRate,
	);
	const sourceFrame = (displayFrame - keyframeDisplayOffset) * playbackRate;
	if (propStatus?.status !== 'keyframed') {
		return sourceFrame;
	}

	// Converting a displayed keyframe back to source frames may introduce rounding
	// error. Resolve its original frame so edits keep the existing keyframe identity,
	// including when source keyframes themselves have fractional frames.
	const tolerance =
		Number.EPSILON *
		Math.max(1, Math.abs(displayFrame), Math.abs(keyframeDisplayOffset)) *
		playbackRate *
		8;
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

export const resolveKeyframeSourceFrame = (
	sourceFrame: KeyframeSourceFrame,
	propStatus: CanUpdateSequencePropStatus | null,
): number => {
	return getKeyframeSourceFrame({
		...(typeof sourceFrame === 'number'
			? {
					displayFrame: sourceFrame,
					keyframeDisplayOffset: 0,
					keyframePlaybackRate: 1 / getKeyframePlaybackRate(propStatus, 1),
				}
			: sourceFrame),
		propStatus,
	});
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
	// Callback keyframes follow the clock of the mounted media, which may
	// repeat or be clipped. Place each keyframe once per visible clock segment.
	if ('volumeKeyframeRanges' in propStatus) {
		return (propStatus.volumeKeyframeRanges as VolumeKeyframeRanges)().flatMap(
			(segment, clockSegment) =>
				keyframes.flatMap((point, sourceIndex) => {
					const projectedFrame =
						segment.rate === 0
							? point.frame === segment.source
								? segment.from
								: NaN
							: segment.from + (point.frame - segment.source) / segment.rate;
					const epsilon = Math.min(
						Number.EPSILON *
							Math.max(1, Math.abs(segment.from), Math.abs(projectedFrame)) *
							4,
						(segment.end - segment.from) / 2,
					);
					const frame =
						Math.abs(projectedFrame - segment.from) <= epsilon
							? segment.from
							: projectedFrame;
					return frame >= segment.from && frame + epsilon < segment.end
						? [{frame, value: point.value, clockSegment, sourceIndex}]
						: [];
				}),
		);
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
