import type {EffectPropClipboardData} from '@remotion/studio-shared';
import {
	Internals,
	type InteractivitySchema,
	type InteractivitySchemaField,
	type PropStatuses,
	type SequencePropsSubscriptionKey,
	type TSequence,
} from 'remotion';
import {
	getClipboardParamValues,
	getClipboardPasteProblem,
	isStatusUnknown,
	type ProjectEffectPropStatuses,
} from './clipboard-paste-check';
import {makeTargetKey} from './effects-clipboard';
import {findEditorLayers} from './find-layers';
import type {EditorLayer} from './get-timeline-sequence-sort-key';
import {getEditorPropStatuses} from './prop-statuses';
import type {EditorSelectionItem} from './selection';
import {propStatusToClipboardParam} from './sequence-prop-clipboard';

type PasteEffectPropEditTarget = {
	readonly fileName: string;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly effectIndex: number;
	readonly fieldKey: string;
	readonly defaultValue: string | null;
	readonly schema: InteractivitySchema;
};

export type PasteEffectPropTarget =
	| {
			readonly type: 'valid';
			readonly targets: PasteEffectPropEditTarget[];
	  }
	| {
			readonly type:
				| 'none'
				| 'unsupported'
				| 'effect-type-mismatch'
				| 'prop-mismatch'
				| 'status-unknown'
				| 'uncopyable'
				| 'incompatible';
	  };

// Returns the effects of a layer as the application shows them. It is called
// before the statuses of the layer are projected, because reading the effects
// can register them.
type GetEffectItems = (
	nodePath: SequencePropsSubscriptionKey,
	effects: TSequence['effects'],
) => readonly {
	readonly definition: {readonly schema: InteractivitySchema};
}[];

const isVisibleFieldSchema = (
	fieldSchema: InteractivitySchemaField | undefined,
): fieldSchema is Exclude<InteractivitySchemaField, {type: 'hidden'}> =>
	fieldSchema !== undefined && fieldSchema.type !== 'hidden';

const getDefaultValue = (
	fieldSchema: Exclude<InteractivitySchemaField, {type: 'hidden'}>,
) =>
	fieldSchema.default !== undefined
		? JSON.stringify(fieldSchema.default)
		: null;

export const getEffectPropClipboardDataFromSelection = ({
	selection,
	propStatuses,
	projectEffectPropStatuses,
}: {
	selection: EditorSelectionItem;
	propStatuses: PropStatuses;
	projectEffectPropStatuses: ProjectEffectPropStatuses;
}): EffectPropClipboardData | null => {
	if (selection.type !== 'sequence-effect-prop') {
		return null;
	}

	const sequenceStatus = projectEffectPropStatuses(
		propStatuses,
		selection.nodePathInfo.sequenceSubscriptionKey,
	)[
		Internals.makeSequencePropsSubscriptionKey(
			selection.nodePathInfo.sequenceSubscriptionKey,
		)
	];
	if (!sequenceStatus || !sequenceStatus.canUpdate) {
		return null;
	}

	const effect = sequenceStatus.effects.find(
		(item) => item.effectIndex === selection.i,
	);
	if (!effect?.canUpdate || effect.importPath === null) {
		return null;
	}

	const prop = getEditorPropStatuses({
		props: effect.props,
		videoConfig:
			selection.nodePathInfo.sequenceSubscriptionKey.videoConfigValues,
		includeCallbackKeyframes: false,
	})[selection.key];
	if (!prop) {
		return null;
	}

	const param = propStatusToClipboardParam(prop);
	if (param === null) {
		return null;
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

const getPasteEffectPropTargetForSelection = ({
	selection,
	payload,
	propStatuses,
	projectEffectPropStatuses,
	getEffectItems,
	tracks,
}: {
	readonly selection: EditorSelectionItem;
	readonly payload: EffectPropClipboardData;
	readonly propStatuses: PropStatuses;
	readonly projectEffectPropStatuses: ProjectEffectPropStatuses;
	readonly getEffectItems: GetEffectItems;
	readonly tracks: readonly EditorLayer[];
}):
	| {type: 'valid'; target: PasteEffectPropEditTarget}
	| Exclude<PasteEffectPropTarget, {type: 'valid'}> => {
	if (
		selection.type !== 'sequence-effect-prop' &&
		selection.type !== 'sequence-effect'
	) {
		return {type: 'none'};
	}

	const target =
		selection.type === 'sequence-effect-prop'
			? {
					effectIndex: selection.i,
					fieldKey: selection.key,
				}
			: {
					effectIndex: selection.i,
					fieldKey: payload.key,
				};

	if (!selection.nodePathInfo.supportsEffects) {
		return {type: 'unsupported'};
	}

	if (
		selection.type === 'sequence-effect-prop' &&
		selection.key !== payload.key
	) {
		return {type: 'prop-mismatch'};
	}

	const [track] = findEditorLayers({
		layers: tracks,
		nodePathInfos: [selection.nodePathInfo],
	});
	const sequence = track?.sequence ?? null;
	if (!sequence) {
		return {type: 'none'};
	}

	const effect = getEffectItems(
		selection.nodePathInfo.sequenceSubscriptionKey,
		sequence.effects,
	)[target.effectIndex]?.definition;
	const fieldSchema = effect
		? Internals.getFlatSchemaWithAllKeys(effect.schema)[target.fieldKey]
		: undefined;
	if (!effect || !isVisibleFieldSchema(fieldSchema)) {
		return {type: 'prop-mismatch'};
	}

	const sequenceStatus = projectEffectPropStatuses(
		propStatuses,
		selection.nodePathInfo.sequenceSubscriptionKey,
	)[
		Internals.makeSequencePropsSubscriptionKey(
			selection.nodePathInfo.sequenceSubscriptionKey,
		)
	];
	if (isStatusUnknown(selection, propStatuses, projectEffectPropStatuses)) {
		return {type: 'status-unknown'};
	}

	if (!sequenceStatus?.canUpdate) {
		return {type: 'uncopyable'};
	}

	const effectStatus = sequenceStatus.effects.find(
		(item) => item.effectIndex === target.effectIndex,
	);
	if (!effectStatus?.canUpdate) {
		return {type: 'uncopyable'};
	}

	if (
		effectStatus.importPath !== payload.effect.importPath ||
		effectStatus.callee !== payload.effect.callee
	) {
		return {type: 'effect-type-mismatch'};
	}

	const propStatus = effectStatus.props[target.fieldKey];
	if (!propStatus) {
		return {type: 'uncopyable'};
	}

	const problem = getClipboardPasteProblem({
		field: fieldSchema,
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
			fileName: selection.nodePathInfo.sequenceSubscriptionKey.absolutePath,
			nodePath: {
				...selection.nodePathInfo.sequenceSubscriptionKey,
				videoConfigValues: sequence.controls?.videoConfigValues ?? null,
			},
			effectIndex: target.effectIndex,
			fieldKey: target.fieldKey,
			defaultValue: getDefaultValue(fieldSchema),
			schema: effect.schema,
		},
	};
};

export const getPasteEffectPropTarget = ({
	selectedItems,
	payload,
	propStatuses,
	projectEffectPropStatuses,
	getEffectItems,
	tracks,
}: {
	readonly selectedItems: readonly EditorSelectionItem[];
	readonly payload: EffectPropClipboardData;
	readonly propStatuses: PropStatuses;
	readonly projectEffectPropStatuses: ProjectEffectPropStatuses;
	readonly getEffectItems: GetEffectItems;
	readonly tracks: readonly EditorLayer[];
}): PasteEffectPropTarget => {
	if (selectedItems.length === 0) {
		return {type: 'none'};
	}

	const targets: PasteEffectPropEditTarget[] = [];
	for (const selection of selectedItems) {
		const result = getPasteEffectPropTargetForSelection({
			selection,
			payload,
			propStatuses,
			projectEffectPropStatuses,
			getEffectItems,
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
					`${makeTargetKey(target.nodePath)}:${target.effectIndex}:${target.fieldKey}`,
					target,
				]),
			).values(),
		],
	};
};
