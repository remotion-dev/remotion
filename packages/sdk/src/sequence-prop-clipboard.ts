import {
	isKeyframeClipboardFieldType,
	isKeyframeInterpolationFunction,
	type EffectClipboardParam,
	type SequencePropClipboardData,
} from '@remotion/studio-shared';
import {Internals, type CanUpdateSequencePropStatus} from 'remotion';
import {
	getClipboardParamValues,
	getClipboardPasteProblem,
} from './clipboard-paste-check';
import {
	getClipboardLayer,
	isClipboardSourceUnknown,
	readClipboardSource,
	type ClipboardSource,
	type ClipboardSourceStatus,
} from './clipboard-source-status';
import type {EditorLayer} from './get-timeline-sequence-sort-key';
import {getLayerKeyframeTiming} from './keyframe-ranges';
import type {EditorSelectionItem} from './selection';
import {
	getStudioSequencePropStatus,
	isCallbackKey,
} from './sequence-keyframe-timing';
import type {TimelinePaste} from './timeline-clipboard';

type LayerPropPaste = Extract<TimelinePaste, {type: 'layer-prop'}>;
type LayerPropChange = Extract<
	LayerPropPaste,
	{canPaste: true}
>['changes'][number];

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

export const getLayerPropStatus = (
	{nodePathInfo, sequence}: Pick<EditorLayer, 'nodePathInfo' | 'sequence'>,
	status: ClipboardSourceStatus | null,
	key: string,
): CanUpdateSequencePropStatus | null => {
	if (!nodePathInfo || !status?.canUpdate || status.props === null) {
		return null;
	}

	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	return getStudioSequencePropStatus(
		{
			[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
				canUpdate: true,
				props: status.props,
				effects: [],
				effectsSource: 'editable',
				durationDependentKeyframes: null,
			},
		},
		nodePath,
		key,
		getLayerKeyframeTiming(sequence),
	);
};

export const getSequencePropClipboardData = (
	source: ClipboardSource,
	selection: Extract<EditorSelectionItem, {type: 'sequence-prop'}>,
): SequencePropClipboardData | 'source-unknown' | 'not-copyable' => {
	const {key} = selection;
	const layer = getClipboardLayer(source, selection.nodePathInfo);
	const status = readClipboardSource(source, selection, [key]);
	const field = layer?.sequence.controls
		? Internals.getFlatSchemaWithAllKeys(layer.sequence.controls.schema)[key]
		: undefined;
	const propStatus =
		layer && field ? getLayerPropStatus(layer, status, key) : null;
	const param = propStatus ? propStatusToClipboardParam(propStatus) : null;
	if (!field || !isKeyframeClipboardFieldType(field.type) || param === null) {
		return isClipboardSourceUnknown(selection, status)
			? 'source-unknown'
			: 'not-copyable';
	}

	return {
		type: 'sequence-prop',
		version: 1,
		remotionClipboard: 'sequence-prop',
		key,
		fieldType: field.type,
		param,
	};
};

const getChange = (
	source: ClipboardSource,
	{key, fieldType, param}: SequencePropClipboardData,
	selection: EditorSelectionItem,
): LayerPropChange | Extract<LayerPropPaste, {canPaste: false}>['reason'] => {
	if (selection.type !== 'sequence-prop' && selection.type !== 'sequence') {
		return 'nothing-selected';
	}

	if (selection.type === 'sequence-prop' && selection.key !== key) {
		return 'different-prop';
	}

	const layer = getClipboardLayer(source, selection.nodePathInfo);
	if (!layer?.sequence.controls || !layer.nodePathInfo) {
		return 'not-editable';
	}

	const {schema} = layer.sequence.controls;
	const field = Internals.getFlatSchemaWithAllKeys(schema)[key];
	if (
		!field ||
		field.type !== fieldType ||
		(param.type === 'keyframed' &&
			param.keyframeSyntax === 'frame-callback' &&
			(!isCallbackKey(key) ||
				!getLayerKeyframeTiming(layer.sequence)?.callback))
	) {
		return 'incompatible';
	}

	const status = readClipboardSource(source, selection, [key]);
	if (isClipboardSourceUnknown(selection, status)) {
		return 'source-unknown';
	}

	const propStatus = getLayerPropStatus(layer, status, key);
	if (
		!propStatus ||
		(param.type === 'keyframed' &&
			propStatus.status === 'static' &&
			propStatus.canKeyframe === false)
	) {
		return 'not-editable';
	}

	const problem = getClipboardPasteProblem({
		field,
		propStatus,
		values: getClipboardParamValues(param),
		keyframed: param.type === 'keyframed',
		insertedEasing: null,
	});
	if (problem !== null) {
		return problem === 'uncopyable' ? 'not-editable' : problem;
	}

	return {
		nodePathInfo: layer.nodePathInfo,
		schema,
		update: {
			key,
			value: param.type === 'static' ? param.value : undefined,
			defaultValue: field.default ?? null,
			retimeKeyframes: param.type === 'static' && key === 'playbackRate',
			clipboardParam: param.type === 'static' ? null : param,
		},
	};
};

export const getLayerPropPaste = (
	source: ClipboardSource,
	payload: SequencePropClipboardData,
	selectedItems: readonly EditorSelectionItem[],
): LayerPropPaste => {
	const changes = new Map<string, LayerPropChange>();
	for (const selection of selectedItems) {
		const change = getChange(source, payload, selection);
		if (typeof change === 'string') {
			return {canPaste: false, type: 'layer-prop', reason: change};
		}

		changes.set(
			Internals.makeSequencePropsSubscriptionKey(
				change.nodePathInfo.sequenceSubscriptionKey,
			),
			change,
		);
	}

	return changes.size === 0
		? {canPaste: false, type: 'layer-prop', reason: 'nothing-selected'}
		: {canPaste: true, type: 'layer-prop', changes: [...changes.values()]};
};
