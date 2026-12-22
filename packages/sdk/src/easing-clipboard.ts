import type {EasingClipboardData} from '@remotion/studio-shared';
import type {PropStatuses} from 'remotion';
import type {EffectProjection} from './clipboard-paste-check';
import type {EditorLayer} from './get-timeline-sequence-sort-key';
import {
	getEasingSelections,
	getSelectedEasingUpdates,
	getTimelineEasingValueForSelection,
	isSelectedEasingSegmentGone,
	type EasingSelection,
	type SelectedEasingUpdate,
} from './selected-easing';
import type {EditorSelectionItem} from './selection';

export const getEasingClipboardDataFromSelection = ({
	selection,
	tracks,
	propStatuses,
	getEffectItems,
	projectEffectPropStatuses,
}: EffectProjection & {
	selection: EasingSelection;
	tracks: readonly EditorLayer[];
	propStatuses: PropStatuses;
}): EasingClipboardData | null => {
	const easing = getTimelineEasingValueForSelection({
		selection,
		tracks,
		propStatuses,
		getEffectItems,
		projectEffectPropStatuses,
	});
	if (easing === null) {
		return null;
	}

	return {
		type: 'easing',
		version: 1,
		remotionClipboard: 'easing',
		easing,
	};
};

type PasteEasingTarget =
	| {
			readonly type: 'valid';
			readonly updates: readonly SelectedEasingUpdate[];
	  }
	| {readonly type: 'none' | 'segment-gone' | 'uncopyable'};

export const getPasteEasingTarget = ({
	selectedItems,
	tracks,
	propStatuses,
	getEffectItems,
	projectEffectPropStatuses,
}: EffectProjection & {
	readonly selectedItems: readonly EditorSelectionItem[];
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
}): PasteEasingTarget => {
	const easingSelections = getEasingSelections(selectedItems);
	if (
		easingSelections.length === 0 ||
		easingSelections.length !== selectedItems.length
	) {
		return {type: 'none'};
	}

	const updates = getSelectedEasingUpdates({
		selections: easingSelections,
		tracks,
		propStatuses,
		getEffectItems,
		projectEffectPropStatuses,
	});
	if (updates.length > 0) {
		return {type: 'valid', updates};
	}

	return {
		type: easingSelections.every((selection) =>
			isSelectedEasingSegmentGone({
				selection,
				tracks,
				propStatuses,
				getEffectItems,
				projectEffectPropStatuses,
			}),
		)
			? 'segment-gone'
			: 'uncopyable',
	};
};
