import {
	isInteractivitySchemaFieldHoldOnly,
	isInteractivitySchemaFieldKeyframable,
	type EffectClipboardParam,
	type KeyframeClipboardData,
} from '@remotion/studio-shared';
import {
	Internals,
	type CanUpdateSequencePropSource,
	type InteractivitySchemaField,
	type PropStatuses,
	type SequencePropsSubscriptionKey,
	type TSequence,
} from 'remotion';
import {normalizeFontWeightForKeyframe} from './keyframe-value';
import type {EditorSelectionItem} from './selection';

export type ProjectEffectPropStatuses = (
	propStatuses: PropStatuses,
	nodePath: SequencePropsSubscriptionKey,
) => PropStatuses;

export type EffectProjection = {
	/**
	 * The effects of a layer as the application shows them. Called before
	 * `projectEffectPropStatuses()`, which may read what this call registers.
	 */
	readonly getEffectItems: (
		nodePath: SequencePropsSubscriptionKey,
		effects: TSequence['effects'],
	) => readonly {readonly definition: TSequence['effects'][number]}[];
	readonly projectEffectPropStatuses: ProjectEffectPropStatuses;
};

export const isStatusUnknown = (
	selection: EditorSelectionItem,
	propStatuses: PropStatuses,
	projectEffectPropStatuses: ProjectEffectPropStatuses,
): boolean => {
	if (selection.type === 'guide') return false;
	const {sequenceSubscriptionKey: nodePath, auxiliaryKeys} =
		selection.nodePathInfo;
	const key = Internals.makeSequencePropsSubscriptionKey(nodePath);
	if (propStatuses[key]) return false;
	const effectIndex =
		'i' in selection
			? selection.i
			: auxiliaryKeys[0] === 'effects'
				? Number(auxiliaryKeys[1])
				: null;
	const status = projectEffectPropStatuses(propStatuses, nodePath)[key];
	// The projection invents effects without an import path for such a layer.
	return !(
		status?.canUpdate &&
		status.effects.some(
			(effect) =>
				effect.effectIndex === effectIndex &&
				effect.canUpdate &&
				effect.importPath !== null,
		)
	);
};

const isFiniteNumber = (value: unknown): boolean =>
	typeof value === 'number' && Number.isFinite(value);

const doesFieldAcceptValue = ({
	field,
	value,
	keyframed,
}: {
	readonly field: InteractivitySchemaField;
	readonly value: unknown;
	readonly keyframed: boolean;
}): boolean => {
	switch (field.type) {
		case 'hidden':
			return true;
		case 'number':
			return (
				isFiniteNumber(value) ||
				(!keyframed && value === null && field.default === null)
			);
		case 'rotation-degrees':
			return isFiniteNumber(value);
		case 'boolean':
			return typeof value === 'boolean';
		case 'enum':
			return typeof value === 'string' && Object.hasOwn(field.variants, value);
		case 'font-weight':
			return keyframed
				? normalizeFontWeightForKeyframe(value) !== null
				: isFiniteNumber(value) || typeof value === 'string';
		case 'scale':
			return isFiniteNumber(value) || typeof value === 'string';
		case 'translate':
			return typeof value === 'string' && !(keyframed && value.includes('%'));
		case 'uv-coordinate':
			return (
				Array.isArray(value) &&
				value.length === 2 &&
				value.every(isFiniteNumber)
			);
		case 'array':
		case 'remotion-captions':
			return Array.isArray(value);
		case 'transition-easing':
			return typeof value === 'object' && value !== null;
		case 'asset':
		case 'color':
		case 'font-family':
		case 'rotation-css':
		case 'string':
		case 'svg-path':
		case 'text-content':
		case 'transform-origin':
			return typeof value === 'string';
		default:
			throw new Error(`Unexpected field: ${field satisfies never}`);
	}
};

export const getClipboardParamValues = (
	param: EffectClipboardParam,
): readonly unknown[] =>
	param.type === 'static'
		? [param.value]
		: param.keyframes.map((keyframe) => keyframe.value);

/** Why values from the clipboard cannot be written into a prop, or `null`. */
export const getClipboardPasteProblem = ({
	field,
	propStatus,
	values,
	keyframed,
	insertedEasing,
}: {
	readonly field: InteractivitySchemaField | null;
	readonly propStatus: CanUpdateSequencePropSource;
	readonly values: readonly unknown[];
	readonly keyframed: boolean;
	// The easings if keyframes are added to the prop, null if its value is replaced.
	readonly insertedEasing: KeyframeClipboardData['easing'] | null;
}): 'uncopyable' | 'incompatible' | null => {
	if (
		propStatus.status === 'computed' ||
		(keyframed &&
			propStatus.status === 'static' &&
			propStatus.canKeyframe === false &&
			(insertedEasing !== null ||
				propStatus.keyframeUnavailableReason === 'outside-component-function'))
	) {
		return 'uncopyable';
	}

	if (field === null) {
		return 'incompatible';
	}

	if (
		insertedEasing !== null &&
		(!isInteractivitySchemaFieldKeyframable(field) ||
			(isInteractivitySchemaFieldHoldOnly(field) &&
				insertedEasing.some((easing) => easing.type !== 'step1')))
	) {
		return 'incompatible';
	}

	return values.every((value) =>
		doesFieldAcceptValue({field, value, keyframed}),
	)
		? null
		: 'incompatible';
};
