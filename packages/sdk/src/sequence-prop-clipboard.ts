import {
	isKeyframeClipboardFieldType,
	isKeyframeInterpolationFunction,
	type EffectClipboardParam,
	type SequencePropClipboardData,
} from '@remotion/studio-shared';
import {
	Internals,
	type CanUpdateSequencePropStatus,
	type InteractivitySchema,
	type PropStatuses,
	type SequencePropsSubscriptionKey,
} from 'remotion';
import {
	getClipboardParamValues,
	getClipboardPasteProblem,
	isStatusUnknown,
	type ProjectEffectPropStatuses,
} from './clipboard-paste-check';
import {findEditorLayers} from './find-layers';
import type {EditorLayer} from './get-timeline-sequence-sort-key';
import {getLayerKeyframeTiming} from './keyframe-ranges';
import type {EditorSelectionItem} from './selection';
import {
	getStudioSequencePropStatus,
	isCallbackKey,
} from './sequence-keyframe-timing';

export const propStatusToClipboardParam = (
	prop: CanUpdateSequencePropStatus,
): EffectClipboardParam | null => {
	if (prop.status === 'computed') {
		return null;
	}

	if (prop.status === 'static') {
		if (prop.codeValue === undefined) {
			return null;
		}

		return {type: 'static', value: prop.codeValue};
	}

	if (!isKeyframeInterpolationFunction(prop.interpolationFunction)) {
		return null;
	}

	return {
		type: 'keyframed',
		...(prop.keyframeSyntax === 'frame-callback'
			? {keyframeSyntax: prop.keyframeSyntax}
			: {}),
		interpolationFunction: prop.interpolationFunction,
		keyframes: prop.keyframes,
		easing: prop.easing,
		clamping: prop.clamping,
		...(prop.output === undefined || prop.output === 'linear'
			? {}
			: {output: prop.output}),
		...(prop.posterize === undefined ? {} : {posterize: prop.posterize}),
	};
};

export const getSequencePropClipboardDataFromSelection = ({
	selection,
	propStatuses,
	tracks,
}: {
	readonly selection: EditorSelectionItem;
	readonly propStatuses: PropStatuses;
	readonly tracks: readonly EditorLayer[];
}): SequencePropClipboardData | null => {
	if (selection.type !== 'sequence-prop') {
		return null;
	}

	const [track] = findEditorLayers({
		layers: tracks,
		nodePathInfos: [selection.nodePathInfo],
	});
	if (!track?.sequence.controls) {
		return null;
	}

	const field = Internals.getFlatSchemaWithAllKeys(
		track.sequence.controls.schema,
	)[selection.key];
	if (!field || !isKeyframeClipboardFieldType(field.type)) {
		return null;
	}

	const propStatus = getStudioSequencePropStatus(
		propStatuses,
		track.nodePathInfo?.sequenceSubscriptionKey ??
			selection.nodePathInfo.sequenceSubscriptionKey,
		selection.key,
		getLayerKeyframeTiming(track.sequence),
	);
	if (!propStatus) {
		return null;
	}

	const param = propStatusToClipboardParam(propStatus);
	if (param === null) {
		return null;
	}

	return {
		type: 'sequence-prop',
		version: 1,
		remotionClipboard: 'sequence-prop',
		key: selection.key,
		fieldType: field.type,
		param,
	};
};

type PasteSequencePropEditTarget = {
	readonly fileName: string;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly fieldKey: string;
	readonly defaultValue: string | null;
	readonly schema: InteractivitySchema;
};

export type PasteSequencePropTarget =
	| {
			readonly type: 'valid';
			readonly targets: PasteSequencePropEditTarget[];
	  }
	| {
			readonly type:
				| 'none'
				| 'prop-mismatch'
				| 'status-unknown'
				| 'uncopyable'
				| 'incompatible';
	  };

const getPasteTargetForSelection = ({
	selection,
	payload,
	propStatuses,
	projectEffectPropStatuses,
	tracks,
}: {
	readonly selection: EditorSelectionItem;
	readonly payload: SequencePropClipboardData;
	readonly propStatuses: PropStatuses;
	readonly projectEffectPropStatuses: ProjectEffectPropStatuses;
	readonly tracks: readonly EditorLayer[];
}):
	| {type: 'valid'; target: PasteSequencePropEditTarget}
	| Exclude<PasteSequencePropTarget, {type: 'valid'}> => {
	if (selection.type !== 'sequence-prop' && selection.type !== 'sequence') {
		return {type: 'none'};
	}

	const fieldKey =
		selection.type === 'sequence-prop' ? selection.key : payload.key;
	if (fieldKey !== payload.key) {
		return {type: 'prop-mismatch'};
	}

	const [track] = findEditorLayers({
		layers: tracks,
		nodePathInfos: [selection.nodePathInfo],
	});
	if (!track?.sequence.controls || !track.nodePathInfo) {
		return {type: 'uncopyable'};
	}

	const {schema} = track.sequence.controls;
	const field = Internals.getFlatSchemaWithAllKeys(schema)[fieldKey];
	if (!field || field.type !== payload.fieldType) {
		return {type: 'incompatible'};
	}

	if (
		payload.param.type === 'keyframed' &&
		payload.param.keyframeSyntax === 'frame-callback' &&
		(!isCallbackKey(fieldKey) ||
			!getLayerKeyframeTiming(track.sequence)?.callback)
	)
		return {type: 'incompatible'};
	const nodePath = track.nodePathInfo.sequenceSubscriptionKey;
	const propStatus = getStudioSequencePropStatus(
		propStatuses,
		nodePath,
		fieldKey,
		getLayerKeyframeTiming(track.sequence),
	);
	if (isStatusUnknown(selection, propStatuses, projectEffectPropStatuses)) {
		return {type: 'status-unknown'};
	}

	if (
		!propStatus ||
		propStatus.status === 'computed' ||
		(payload.param.type === 'keyframed' &&
			propStatus.status === 'static' &&
			propStatus.canKeyframe === false)
	) {
		return {type: 'uncopyable'};
	}

	const problem = getClipboardPasteProblem({
		field,
		propStatus,
		values: getClipboardParamValues(payload.param),
		keyframed: payload.param.type === 'keyframed',
		insertedEasing: null,
	});
	if (problem !== null) {
		return {type: problem};
	}

	return {
		type: 'valid',
		target: {
			fileName: nodePath.absolutePath,
			nodePath,
			fieldKey,
			defaultValue:
				field.default === undefined ? null : JSON.stringify(field.default),
			schema,
		},
	};
};

export const getPasteSequencePropTarget = ({
	selectedItems,
	payload,
	propStatuses,
	projectEffectPropStatuses,
	tracks,
}: {
	readonly selectedItems: readonly EditorSelectionItem[];
	readonly payload: SequencePropClipboardData;
	readonly propStatuses: PropStatuses;
	readonly projectEffectPropStatuses: ProjectEffectPropStatuses;
	readonly tracks: readonly EditorLayer[];
}): PasteSequencePropTarget => {
	if (selectedItems.length === 0) {
		return {type: 'none'};
	}

	const targets: PasteSequencePropEditTarget[] = [];
	for (const selection of selectedItems) {
		const result = getPasteTargetForSelection({
			selection,
			payload,
			propStatuses,
			projectEffectPropStatuses,
			tracks,
		});
		if (result.type !== 'valid') {
			return result;
		}

		targets.push(result.target);
	}

	return {
		type: 'valid',
		targets: [
			...new Map(
				targets.map((target) => [
					Internals.makeSequencePropsSubscriptionKey(target.nodePath),
					target,
				]),
			).values(),
		],
	};
};
