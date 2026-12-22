import {
	findEditorLayers,
	getEditorKeyframeChangeOptimisticValue,
	getEditorKeyframeEasingChange,
	getTimelineKeyframeEasing,
	type EditorKeyframeEasing,
	type SequenceNodePathInfo,
	type TimelineKeyframeEasingReason,
} from '@remotion/sdk';
import type {
	CanUpdateSequencePropStatus,
	CanUpdateSequencePropStatusKeyframed,
	DragOverrideValue,
	InteractivitySchema,
	PropStatuses,
	SequencePropsSubscriptionKey,
} from 'remotion';
import {Internals} from 'remotion';
import type {EditorLayer} from '../../helpers/get-timeline-sequence-sort-key';
import {getProjectedEffectPropStatuses} from '../../helpers/optimistic-effect-projection';
import {callBatchUpdateKeyframeSettings} from './call-update-keyframe-settings';
import {parseKeyframeFieldFromNodePath} from './parse-keyframe-field-from-node-path';
import type {KeyframePreviewContext} from './preview-keyframe-changes';
import {getLayerKeyframeTiming} from './sequence-keyframe-timing';
import {
	getStudioSequencePropStatus,
	withKeyframeTiming,
} from './sequence-keyframe-timing';
import type {
	TimelineEasingSelection,
	TimelineSelection,
} from './TimelineSelection';

export type EasingSelection = TimelineEasingSelection;
export type TimelineEasingValue = EditorKeyframeEasing;

export type SelectedEasingUpdate = {
	readonly fileName: string;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly fieldKey: string;
	readonly schema: InteractivitySchema;
	readonly segmentIndex: number;
	readonly currentEasing: EditorKeyframeEasing;
	readonly propStatus: CanUpdateSequencePropStatusKeyframed;
} & (
	| {readonly type: 'sequence'}
	| {readonly type: 'effect'; readonly effectIndex: number}
);

const isEasingSelection = (
	selection: TimelineSelection,
): selection is EasingSelection => selection.type === 'easing';

const getEasingUpdate = ({
	selection,
	field,
	schema,
	propStatus,
}: {
	readonly selection: EasingSelection;
	readonly field:
		| {readonly type: 'sequence'; readonly fieldKey: string}
		| {
				readonly type: 'effect';
				readonly effectIndex: number;
				readonly fieldKey: string;
		  };
	readonly schema: InteractivitySchema;
	readonly propStatus: CanUpdateSequencePropStatus | null;
}): SelectedEasingUpdate | TimelineKeyframeEasingReason | null => {
	if (propStatus?.status !== 'keyframed') {
		return null;
	}

	const easing = getTimelineKeyframeEasing({
		schema,
		key: field.fieldKey,
		propStatus,
		segmentIndex: selection.segmentIndex,
	});
	if (!easing.canEdit) {
		return easing.reason;
	}

	const nodePath = selection.nodePathInfo.sequenceSubscriptionKey;
	return {
		...(field.type === 'sequence'
			? {type: 'sequence' as const}
			: {type: 'effect' as const, effectIndex: field.effectIndex}),
		fileName: nodePath.absolutePath,
		nodePath,
		nodePathInfo: selection.nodePathInfo,
		fieldKey: field.fieldKey,
		schema,
		segmentIndex: selection.segmentIndex,
		currentEasing: easing.easing,
		propStatus,
	};
};

const getSelectedEasingUpdateOrReason = ({
	selection,
	tracks,
	propStatuses,
}: {
	selection: EasingSelection;
	tracks: readonly EditorLayer[];
	propStatuses: PropStatuses;
}): SelectedEasingUpdate | TimelineKeyframeEasingReason | null => {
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

		return getEasingUpdate({
			selection,
			field,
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
	return getEasingUpdate({
		selection,
		field,
		schema: effect.schema,
		propStatus: withKeyframeTiming(
			effectStatus.type === 'can-update-effect'
				? (effectStatus.props[field.fieldKey] ?? null)
				: null,
			getLayerKeyframeTiming(sequence),
		),
	});
};

export const getSelectedEasingUpdate = (args: {
	selection: EasingSelection;
	tracks: readonly EditorLayer[];
	propStatuses: PropStatuses;
}): SelectedEasingUpdate | null => {
	const result = getSelectedEasingUpdateOrReason(args);
	return typeof result === 'string' ? null : result;
};

export const isSelectedEasingSegmentGone = (args: {
	selection: EasingSelection;
	tracks: readonly EditorLayer[];
	propStatuses: PropStatuses;
}): boolean => getSelectedEasingUpdateOrReason(args) === 'segment-not-found';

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
