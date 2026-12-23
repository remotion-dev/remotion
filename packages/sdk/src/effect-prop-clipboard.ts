import type {EffectPropClipboardData} from '@remotion/studio-shared';
import {
	Internals,
	type CanUpdateEffectPropsResponse,
	type CanUpdateSequencePropSource,
	type InteractivitySchema,
} from 'remotion';
import {
	getClipboardParamValues,
	getClipboardPasteProblem,
} from './clipboard-paste-check';
import {
	findClipboardEffect,
	getClipboardLayer,
	isClipboardSourceUnknown,
	readClipboardSource,
	type ClipboardSource,
} from './clipboard-source-status';
import {makeTargetKey} from './effects-clipboard';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';
import {getEditorPropStatuses} from './prop-statuses';
import type {EditorSelectionItem} from './selection';
import {propStatusToClipboardParam} from './sequence-prop-clipboard';
import type {TimelinePaste} from './timeline-clipboard';

type EffectPropPaste = Extract<TimelinePaste, {type: 'effect-prop'}>;
type EffectPropChange = Extract<
	EffectPropPaste,
	{canPaste: true}
>['changes'][number];

/** By default, `getNodeProps()` only lists the params that are written in the source. */
export const readUnwrittenParamStatus = ({
	source,
	layer: {sequence},
	nodePathInfo,
	effect,
	effectSchemas,
	key,
}: {
	readonly source: ClipboardSource;
	readonly layer: EditorLayer;
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly effect: Extract<CanUpdateEffectPropsResponse, {canUpdate: true}>;
	readonly effectSchemas: readonly InteractivitySchema[] | null;
	readonly key: string;
}): CanUpdateSequencePropSource | null => {
	const {effectIndex, hasUnlistedParams} = effect;
	if (hasUnlistedParams || effectSchemas !== null) {
		return null;
	}

	const effectKeys: string[][] = new Array(effectIndex + 1).fill([]);
	effectKeys[effectIndex] = [key];
	const listed = findClipboardEffect(
		source.getSourceStatus({nodePathInfo, sequence, keys: [], effectKeys}),
		effectIndex,
	);
	return (
		(listed?.canUpdate ? listed.props[key] : null) ?? {
			status: 'static',
			codeValue: undefined,
			keyframeDisplayOffsetAdjustment: null,
		}
	);
};

export const getEffectPropClipboardData = (
	source: ClipboardSource,
	selection: Extract<EditorSelectionItem, {type: 'sequence-effect-prop'}>,
): EffectPropClipboardData | 'source-unknown' | 'not-copyable' => {
	const status = readClipboardSource(source, selection, []);
	const effect = findClipboardEffect(status, selection.i);
	const prop =
		effect?.canUpdate && effect.importPath !== null
			? getEditorPropStatuses({
					props: effect.props,
					videoConfig:
						selection.nodePathInfo.sequenceSubscriptionKey.videoConfigValues,
					includeCallbackKeyframes: false,
				})[selection.key]
			: null;
	const param = prop ? propStatusToClipboardParam(prop) : null;
	if (!effect?.canUpdate || effect.importPath === null || param === null) {
		return isClipboardSourceUnknown(selection, status)
			? 'source-unknown'
			: 'not-copyable';
	}

	return {
		type: 'effect-prop',
		version: 1,
		remotionClipboard: 'effect-prop',
		effect: {
			callee: effect.callee,
			importPath: effect.importPath,
		},
		key: selection.key,
		param,
	};
};

const getChange = (
	source: ClipboardSource,
	payload: EffectPropClipboardData,
	selection: EditorSelectionItem,
): EffectPropChange | Extract<EffectPropPaste, {canPaste: false}>['reason'] => {
	if (
		selection.type !== 'sequence-effect-prop' &&
		selection.type !== 'sequence-effect'
	) {
		return 'nothing-selected';
	}

	const {key, param} = payload;
	if (!selection.nodePathInfo.supportsEffects) {
		return 'effects-not-supported';
	}

	if (selection.type === 'sequence-effect-prop' && selection.key !== key) {
		return 'different-prop';
	}

	const layer = getClipboardLayer(source, selection.nodePathInfo);
	if (!layer?.nodePathInfo) {
		return 'nothing-selected';
	}

	const status = readClipboardSource(source, selection, []);
	const effectSchemas = status?.canUpdate ? status.effectSchemas : null;
	const schema = effectSchemas
		? effectSchemas[selection.i]
		: layer.sequence.effects[selection.i]?.schema;
	const isUnknown = isClipboardSourceUnknown(selection, status);
	const effect = findClipboardEffect(status, selection.i);
	if (!schema && effectSchemas === null && (isUnknown || effect !== null)) {
		return 'source-unknown';
	}

	const field = schema
		? Internals.getFlatSchemaWithAllKeys(schema)[key]
		: undefined;
	if (!schema || !field || field.type === 'hidden') {
		return 'different-prop';
	}

	if (isUnknown) {
		return 'source-unknown';
	}

	if (!effect?.canUpdate) {
		return 'not-editable';
	}

	if (
		effect.importPath !== payload.effect.importPath ||
		effect.callee !== payload.effect.callee
	) {
		return 'different-effect';
	}

	const propStatus =
		effect.props[key] ??
		readUnwrittenParamStatus({
			source,
			layer,
			nodePathInfo: selection.nodePathInfo,
			effect,
			effectSchemas,
			key,
		});
	if (propStatus === null) {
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

	const defaultValue = field.default ?? null;
	return {
		nodePathInfo: layer.nodePathInfo,
		effectIndex: selection.i,
		schema,
		update:
			param.type === 'static'
				? {key, value: param.value, defaultValue}
				: {key, effectParam: param, defaultValue},
	};
};

export const getEffectPropPaste = (
	source: ClipboardSource,
	payload: EffectPropClipboardData,
	selectedItems: readonly EditorSelectionItem[],
): EffectPropPaste => {
	const changes = new Map<string, EffectPropChange>();
	for (const selection of selectedItems) {
		const change = getChange(source, payload, selection);
		if (typeof change === 'string') {
			return {canPaste: false, type: 'effect-prop', reason: change};
		}

		changes.set(
			`${makeTargetKey(change.nodePathInfo.sequenceSubscriptionKey)}:${change.effectIndex}`,
			change,
		);
	}

	return changes.size === 0
		? {canPaste: false, type: 'effect-prop', reason: 'nothing-selected'}
		: {canPaste: true, type: 'effect-prop', changes: [...changes.values()]};
};
