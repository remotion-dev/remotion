import {
	EditorInternals,
	findEditorLayers,
	getEditorKeyframeChangeOptimisticValue,
	type EditorKeyframeEasing,
	type SelectedEasingUpdate,
} from '@remotion/sdk';
import type {DragOverrideValue, PropStatuses} from 'remotion';
import {Internals} from 'remotion';
import type {EditorLayer} from '../../helpers/get-timeline-sequence-sort-key';
import {getProjectedEffectPropStatuses} from '../../helpers/optimistic-effect-projection';
import {callBatchUpdateKeyframeSettings} from './call-update-keyframe-settings';
import {parseKeyframeFieldFromNodePath} from './parse-keyframe-field-from-node-path';
import type {KeyframePreviewContext} from './preview-keyframe-changes';
import {getLayerKeyframeTiming} from './sequence-keyframe-timing';
import {getStudioSequencePropStatus} from './sequence-keyframe-timing';
import type {
	TimelineEasingSelection,
	TimelineSelection,
} from './TimelineSelection';

const {getKeyframeEasingUpdate} = EditorInternals;

export type EasingSelection = TimelineEasingSelection;
export type TimelineEasingValue = EditorKeyframeEasing;
export type {SelectedEasingUpdate};

const isEasingSelection = (
	selection: TimelineSelection,
): selection is EasingSelection => selection.type === 'easing';

export const getSelectedEasingUpdate = ({
	selection,
	tracks,
	propStatuses,
}: {
	selection: EasingSelection;
	tracks: readonly EditorLayer[];
	propStatuses: PropStatuses;
}): SelectedEasingUpdate | null => {
	const field = parseKeyframeFieldFromNodePath(
		selection.nodePathInfo.auxiliaryKeys,
	);
	if (field === null) {
		return null;
	}

	const [track] = findEditorLayers({
		layers: tracks,
		nodePathInfos: [selection.nodePathInfo],
	});
	const sequence = track?.sequence ?? null;
	if (!sequence) {
		return null;
	}

	const nodePath = selection.nodePathInfo.sequenceSubscriptionKey;

	if (field.type === 'sequence') {
		if (!sequence.controls) {
			return null;
		}

		return getKeyframeEasingUpdate({
			field,
			nodePathInfo: selection.nodePathInfo,
			segmentIndex: selection.segmentIndex,
			schema: sequence.controls.schema,
			propStatus: getStudioSequencePropStatus(
				propStatuses,
				nodePath,
				field.fieldKey,
				getLayerKeyframeTiming(sequence),
			),
		});
	}

	const effect = Internals.OptimisticEffects.getItems(
		nodePath,
		sequence.effects,
	)[field.effectIndex]?.definition;
	if (!effect) {
		return null;
	}

	const effectStatus = getProjectedEffectPropStatuses({
		propStatuses,
		nodePath,
		effectIndex: field.effectIndex,
	});
	return getKeyframeEasingUpdate({
		field,
		nodePathInfo: selection.nodePathInfo,
		segmentIndex: selection.segmentIndex,
		schema: effect.schema,
		propStatus:
			effectStatus.type === 'can-update-effect'
				? effectStatus.props[field.fieldKey]
				: null,
	});
};

export const getSelectedEasingUpdates = ({
	selections,
	tracks,
	propStatuses,
}: {
	readonly selections: readonly TimelineSelection[];
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
}): SelectedEasingUpdate[] => {
	return getEasingSelections(selections)
		.map((selection) =>
			getSelectedEasingUpdate({
				selection,
				tracks,
				propStatuses,
			}),
		)
		.filter((update): update is SelectedEasingUpdate => update !== null);
};

/** Previews an easing on the segment of a selected easing update. */
export const makeEasingDragOverride = ({
	update,
	easing,
}: {
	readonly update: SelectedEasingUpdate;
	readonly easing: TimelineEasingValue;
}): DragOverrideValue | null => {
	return getEditorKeyframeChangeOptimisticValue({
		propStatus: update.propStatus,
		change: {
			nodePathInfo: update.nodePathInfo,
			effectIndex: update.type === 'effect' ? update.effectIndex : null,
			key: update.fieldKey,
			schema: update.schema,
			operation: {
				type: 'easing',
				segmentIndex: update.segmentIndex,
				easing,
			},
		},
	});
};

export const getEasingSelections = (
	selections: readonly TimelineSelection[],
): EasingSelection[] => selections.filter(isEasingSelection);

export const getTimelineEasingValueForSelection = ({
	selection,
	tracks,
	propStatuses,
}: {
	selection: EasingSelection;
	tracks: readonly EditorLayer[];
	propStatuses: PropStatuses;
}): TimelineEasingValue | null => {
	return (
		getSelectedEasingUpdate({
			selection,
			tracks,
			propStatuses,
		})?.currentEasing ?? null
	);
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
