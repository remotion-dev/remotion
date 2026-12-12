import type {
	CanUpdateSequencePropStatus,
	CanUpdateSequencePropStatusStatic,
	DragOverrideValue,
} from 'remotion';
import {Internals} from 'remotion';
import {copyText} from '../../helpers/copy-text';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {showNotification} from '../Notifications/NotificationCenter';
import {
	getKeyframeDisplayOffset,
	getKeyframeLocalFrame,
	getKeyframeSourceFrame,
} from './get-timeline-keyframes';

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
	readonly propStatus: CanUpdateSequencePropStatus;
	readonly dragOverrideValue: DragOverrideValue | undefined;
	readonly defaultValue: unknown;
	readonly runtimeValue: unknown;
	readonly displayFrame: number;
	readonly keyframeDisplayOffset: number;
	readonly keyframePlaybackRate: number;
}): unknown => {
	if (propStatus.status === 'computed') {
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

	const status: CanUpdateSequencePropStatusStatic =
		propStatus.status === 'keyframed'
			? {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: Internals.interpolateKeyframedStatus({
						forceSpringAllowTail: false,
						frame: sourceFrame,
						status: propStatus,
					}),
				}
			: propStatus;

	return Internals.getEffectiveVisualModeValue({
		propStatus: status,
		dragOverrideValue,
		defaultValue,
		frame: getKeyframeLocalFrame(sourceFrame, propStatus),
		shouldResortToDefaultValueIfUndefined: true,
	});
};

export const formatValueForClipboard = (value: unknown): string | null => {
	if (value === undefined) {
		return null;
	}

	if (typeof value === 'string') {
		return value;
	}

	return JSON.stringify(value) ?? null;
};

export const getCopyValueMenuItem = ({
	getValue,
}: {
	// Pass a function to only resolve the value once the item is clicked.
	readonly getValue: () => unknown;
}): ComboboxValue => {
	return {
		type: 'item',
		id: 'copy-value',
		keyHint: null,
		label: 'Copy value',
		leftItem: null,
		disabled: false,
		onClick: () => {
			const text = formatValueForClipboard(getValue());
			if (text === null) {
				showNotification('This property has no value to copy', 2000);
				return;
			}

			copyText(text).catch((err) => {
				showNotification(
					`Could not copy to clipboard: ${(err as Error).message}`,
					2000,
				);
			});
		},
		quickSwitcherLabel: null,
		subMenu: null,
		value: 'copy-value',
	};
};
