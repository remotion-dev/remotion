import type {
	CanUpdateSequencePropStatus,
	CanUpdateSequencePropStatusKeyframed,
	InteractivitySchema,
	PropStatuses,
	SequencePropsSubscriptionKey,
} from 'remotion';
import {Internals} from 'remotion';
import type {EffectProjection} from './clipboard-paste-check';
import {findEditorLayers} from './find-layers';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';
import {
	getTimelineKeyframeEasing,
	type TimelineKeyframeEasingReason,
} from './keyframe-easing';
import {getLayerKeyframeTiming, withKeyframeTiming} from './keyframe-ranges';
import type {EditorKeyframeEasing} from './keyframes';
import {parseKeyframeFieldFromNodePath} from './parse-keyframe-field-from-node-path';
import type {EditorSelectionItem} from './selection';
import {getStudioSequencePropStatus} from './sequence-keyframe-timing';

export type EasingSelection = Extract<EditorSelectionItem, {type: 'easing'}>;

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
	selection: EditorSelectionItem,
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
	getEffectItems,
	projectEffectPropStatuses,
}: EffectProjection & {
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

	const effect = getEffectItems(nodePath, sequence.effects)[field.effectIndex]
		?.definition;
	if (!effect) {
		return null;
	}

	const effectStatus = Internals.getEffectPropStatusesCtx({
		propStatuses: projectEffectPropStatuses(propStatuses, nodePath),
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

export const getSelectedEasingUpdate = (
	args: EffectProjection & {
		selection: EasingSelection;
		tracks: readonly EditorLayer[];
		propStatuses: PropStatuses;
	},
): SelectedEasingUpdate | null => {
	const result = getSelectedEasingUpdateOrReason(args);
	return typeof result === 'string' ? null : result;
};

export const isSelectedEasingSegmentGone = (
	args: EffectProjection & {
		selection: EasingSelection;
		tracks: readonly EditorLayer[];
		propStatuses: PropStatuses;
	},
): boolean => getSelectedEasingUpdateOrReason(args) === 'segment-not-found';

export const getEasingSelections = (
	selections: readonly EditorSelectionItem[],
): EasingSelection[] => selections.filter(isEasingSelection);

export const getSelectedEasingUpdates = ({
	selections,
	tracks,
	propStatuses,
	getEffectItems,
	projectEffectPropStatuses,
}: EffectProjection & {
	readonly selections: readonly EditorSelectionItem[];
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
}): SelectedEasingUpdate[] => {
	return getEasingSelections(selections)
		.map((selection) =>
			getSelectedEasingUpdate({
				selection,
				tracks,
				propStatuses,
				getEffectItems,
				projectEffectPropStatuses,
			}),
		)
		.filter((update): update is SelectedEasingUpdate => update !== null);
};

export const getTimelineEasingValueForSelection = ({
	selection,
	tracks,
	propStatuses,
	getEffectItems,
	projectEffectPropStatuses,
}: EffectProjection & {
	selection: EasingSelection;
	tracks: readonly EditorLayer[];
	propStatuses: PropStatuses;
}): EditorKeyframeEasing | null => {
	return (
		getSelectedEasingUpdate({
			selection,
			tracks,
			propStatuses,
			getEffectItems,
			projectEffectPropStatuses,
		})?.currentEasing ?? null
	);
};
