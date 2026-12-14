import type {
	CanUpdateSequencePropStatus,
	CanUpdateSequencePropStatusKeyframed,
	CanUpdateSequencePropStatusStatic,
	DragOverrideValue,
} from 'remotion';
import {Internals} from 'remotion';
import {
	getKeyframeDisplayOffset,
	getKeyframeLocalFrame,
	getKeyframeSourceFrame,
} from './get-timeline-keyframes';

export const getTimelineKeyframedValueAtSourceFrame = (
	propStatus: CanUpdateSequencePropStatusKeyframed,
	sourceFrame: number,
) => {
	if (!Number.isFinite(sourceFrame)) {
		return null;
	}

	return Internals.interpolateKeyframedStatus({
		forceSpringAllowTail: false,
		frame: sourceFrame,
		status: propStatus,
	});
};

// Resolves the value that the row shows at `displayFrame`, without the
// rounding that is applied for display.
export const getPropValueAtFrame = ({
	propStatus,
	dragOverrideValue,
	defaultValue,
	runtimeValue,
	displayFrame,
	keyframeDisplayOffset,
	keyframePlaybackRate,
}: {
	readonly propStatus: CanUpdateSequencePropStatus | null;
	readonly dragOverrideValue: DragOverrideValue | undefined;
	readonly defaultValue: unknown;
	readonly runtimeValue: unknown;
	readonly displayFrame: number;
	readonly keyframeDisplayOffset: number;
	readonly keyframePlaybackRate: number;
}): unknown => {
	if (propStatus === null || propStatus.status === 'computed') {
		return runtimeValue;
	}

	const sourceFrame = getKeyframeSourceFrame({
		displayFrame,
		// Shifted the same way as the frame the row displays.
		keyframeDisplayOffset: getKeyframeDisplayOffset({
			propStatus,
			keyframeDisplayOffset,
			keyframePlaybackRate,
		}),
		keyframePlaybackRate,
		propStatus,
	});
	if (!Number.isFinite(sourceFrame)) {
		return undefined;
	}

	let status: CanUpdateSequencePropStatusStatic;
	if (propStatus.status === 'keyframed') {
		const codeValue = getTimelineKeyframedValueAtSourceFrame(
			propStatus,
			sourceFrame,
		);
		if (codeValue === null) {
			return undefined;
		}

		status = {
			status: 'static',
			keyframeDisplayOffsetAdjustment: null,
			codeValue,
		};
	} else {
		status = propStatus;
	}

	return Internals.getEffectiveVisualModeValue({
		propStatus: status,
		dragOverrideValue,
		defaultValue,
		frame: getKeyframeLocalFrame(sourceFrame, propStatus),
		shouldResortToDefaultValueIfUndefined: true,
	});
};
