import type {EasingClipboardData} from '@remotion/studio-shared';
import type {ClipboardSource} from './clipboard-source-status';
import type {EditorKeyframeEasing} from './keyframes';
import {
	getSelectedEasing,
	type EasingSelection,
	type SelectedEasingUpdate,
} from './selected-easing';
import type {EditorSelectionItem} from './selection';
import type {TimelinePaste} from './timeline-clipboard';

type EasingPaste = Extract<TimelinePaste, {type: 'easing'}>;

export const getEasingClipboardData = (
	source: ClipboardSource,
	selection: EasingSelection,
):
	| EasingClipboardData
	| Exclude<ReturnType<typeof getSelectedEasing>, object> => {
	const easing = getSelectedEasing(source, selection);
	return typeof easing === 'string'
		? easing
		: {
				type: 'easing',
				version: 1,
				remotionClipboard: 'easing',
				easing: easing.currentEasing,
			};
};

export const getEasingPaste = (
	source: ClipboardSource,
	easing: EditorKeyframeEasing,
	selectedItems: readonly EditorSelectionItem[],
): EasingPaste => {
	const easingSelections = selectedItems.filter(
		(selection) => selection.type === 'easing',
	);
	if (
		easingSelections.length === 0 ||
		easingSelections.length !== selectedItems.length
	) {
		return {canPaste: false, type: 'easing', reason: 'nothing-selected'};
	}

	const results = easingSelections.map((selection) =>
		getSelectedEasing(source, selection),
	);
	const updates = results.filter(
		(result): result is SelectedEasingUpdate => typeof result !== 'string',
	);
	if (updates.length === 0) {
		return {
			canPaste: false,
			type: 'easing',
			reason: results.every((result) => result === 'segment-not-found')
				? 'segment-not-found'
				: results.includes('source-unknown')
					? 'source-unknown'
					: 'not-editable',
		};
	}

	return {
		canPaste: true,
		type: 'easing',
		changes: updates.map((update) => ({
			nodePathInfo: update.nodePathInfo,
			effectIndex: update.type === 'effect' ? update.effectIndex : null,
			key: update.fieldKey,
			schema: update.schema,
			operation: {type: 'easing', segmentIndex: update.segmentIndex, easing},
		})),
	};
};
