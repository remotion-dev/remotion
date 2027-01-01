import {
	EditorInternals,
	getEditorKeyframeChangeOptimisticValue,
	getEditorKeyframeEasingChange,
	type EditorKeyframeEasing,
} from '@remotion/sdk';
import type {DragOverrideValue, PropStatuses} from 'remotion';
import type {EditorLayer} from '../../helpers/get-timeline-sequence-sort-key';
import {getClipboardSourceStatus} from '../../helpers/optimistic-effect-projection';
import {callBatchUpdateKeyframeSettings} from './call-update-keyframe-settings';
import type {KeyframePreviewContext} from './preview-keyframe-changes';
import type {
	TimelineEasingSelection,
	TimelineSelection,
} from './TimelineSelection';

export type EasingSelection = TimelineEasingSelection;
export type TimelineEasingValue = EditorKeyframeEasing;

export type SelectedEasingUpdate = Exclude<
	ReturnType<typeof EditorInternals.getSelectedEasing>,
	string
>;

export const getEasingSelections = (
	selections: readonly TimelineSelection[],
): EasingSelection[] =>
	selections.filter((selection) => selection.type === 'easing');

export const getSelectedEasingUpdate = ({
	selection,
	tracks,
	propStatuses,
}: {
	selection: EasingSelection;
	tracks: readonly EditorLayer[];
	propStatuses: PropStatuses;
}): SelectedEasingUpdate | null => {
	const easing = EditorInternals.getSelectedEasing(
		{
			layers: tracks,
			getSourceStatus: (options) =>
				getClipboardSourceStatus({...options, propStatuses}),
		},
		selection,
	);
	return typeof easing === 'string' ? null : easing;
};

export const getSelectedEasingUpdates = ({
	selections,
	...source
}: {
	readonly selections: readonly TimelineSelection[];
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
}): SelectedEasingUpdate[] =>
	getEasingSelections(selections)
		.map((selection) => getSelectedEasingUpdate({selection, ...source}))
		.filter((update) => update !== null);

/** Previews an easing on the segment of a selected easing update. */
export const makeEasingDragOverride = ({
	update,
	easing,
}: {
	readonly update: SelectedEasingUpdate;
	readonly easing: TimelineEasingValue;
}): DragOverrideValue | null => {
	const result = getEditorKeyframeEasingChange({
		nodePathInfo: update.nodePathInfo,
		effectIndex: update.type === 'effect' ? update.effectIndex : null,
		schema: update.schema,
		key: update.fieldKey,
		propStatus: update.propStatus,
		segmentIndex: update.segmentIndex,
		easing,
	});
	if (!result.canEdit) {
		return null;
	}

	return getEditorKeyframeChangeOptimisticValue({
		propStatus: update.propStatus,
		change: result.change,
	});
};

export const updateSelectedTimelineEasings = ({
	updates,
	setters,
	getSnapshot,
	clientId,
	easing,
}: KeyframePreviewContext & {
	updates: readonly SelectedEasingUpdate[];
	clientId: string;
	easing: TimelineEasingValue;
}): Promise<void> | null => {
	if (updates.length === 0) {
		return null;
	}

	return callBatchUpdateKeyframeSettings({
		sequenceKeyframes: updates
			.filter((update) => update.type === 'sequence')
			.map((update) => ({
				fileName: update.fileName,
				nodePath: update.nodePath,
				fieldKey: update.fieldKey,
				settings: {
					type: 'easing',
					segmentIndex: update.segmentIndex,
					easing,
				},
				schema: update.schema,
			})),
		effectKeyframes: updates
			.filter((update) => update.type === 'effect')
			.map((update) => ({
				fileName: update.fileName,
				nodePath: update.nodePath,
				effectIndex: update.effectIndex,
				fieldKey: update.fieldKey,
				settings: {
					type: 'easing',
					segmentIndex: update.segmentIndex,
					easing,
				},
				schema: update.schema,
			})),
		setters,
		getSnapshot,
		clientId,
	});
};
