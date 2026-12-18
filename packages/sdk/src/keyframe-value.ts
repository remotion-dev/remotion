import {
	isSchemaFieldHoldOnly,
	isSchemaFieldKeyframable,
} from '@remotion/studio-shared';
import type {
	CanUpdateSequencePropStatus,
	CanUpdateSequencePropStatusKeyframed,
	InteractivitySchema,
} from 'remotion';
import {Internals} from 'remotion';
import {getKeyframeLocalFrame} from './keyframe-frames';
import type {EditorOptimisticValue} from './optimistic-value';

export const normalizeFontWeightForKeyframe = (
	value: unknown,
): number | null => {
	if (value === 'normal') {
		return 400;
	}

	if (value === 'bold') {
		return 700;
	}

	if (typeof value === 'number') {
		return Number.isFinite(value) ? value : null;
	}

	if (typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value)) {
		return Number(value);
	}

	return null;
};

/**
 * Whether keyframes can be added to a prop: the schema field supports
 * interpolation and the source value is not computed.
 */
export const isEditorKeyframablePropStatus = ({
	propStatus,
	schema,
	key,
}: {
	readonly propStatus: CanUpdateSequencePropStatus;
	readonly schema: InteractivitySchema;
	readonly key: string;
}): boolean => {
	if (propStatus.status === 'computed') {
		return false;
	}

	if (propStatus.status === 'static' && propStatus.canKeyframe === false) {
		return false;
	}

	return isSchemaFieldKeyframable({schema, key});
};

/**
 * The value a prop has at a frame of its source clock, including an active
 * optimistic value. Static props return their code value, keyframed props the
 * interpolated value. `null` when the source has no value, e.g. a computed
 * prop or a static prop that is not set and has no default.
 */
export const getEditorKeyframeValueAtSourceFrame = ({
	propStatus,
	sourceFrame,
	defaultValue,
	dragOverrideValue,
}: {
	readonly propStatus: CanUpdateSequencePropStatus;
	readonly sourceFrame: number;
	readonly defaultValue: unknown;
	readonly dragOverrideValue: EditorOptimisticValue | undefined;
}): unknown | null => {
	if (propStatus.status === 'computed') {
		return null;
	}

	const value = Internals.getEffectiveVisualModeValue({
		propStatus,
		dragOverrideValue,
		frame: getKeyframeLocalFrame(sourceFrame, propStatus),
		defaultValue,
		shouldResortToDefaultValueIfUndefined: true,
	});

	return value === undefined ? null : value;
};

/**
 * The value to write into a new keyframe of a prop: the current value,
 * converted to a representation that can be interpolated.
 */
export const getEditorKeyframeValueToAdd = ({
	propStatus,
	schema,
	key,
	sourceFrame,
	defaultValue,
	dragOverrideValue,
}: {
	readonly propStatus: CanUpdateSequencePropStatus;
	readonly schema: InteractivitySchema;
	readonly key: string;
	readonly sourceFrame: number;
	readonly defaultValue: unknown;
	readonly dragOverrideValue: EditorOptimisticValue | undefined;
}): unknown | null => {
	const value = getEditorKeyframeValueAtSourceFrame({
		propStatus,
		sourceFrame,
		defaultValue,
		dragOverrideValue,
	});
	if (value === null) {
		return null;
	}

	return Internals.getFlatSchemaWithAllKeys(schema)[key]?.type === 'font-weight'
		? normalizeFontWeightForKeyframe(value)
		: value;
};

/**
 * Previews a value at a keyframe of a keyframed prop: replaces the keyframe at
 * the frame or inserts one. A new segment of a hold-only field holds.
 */
export const getKeyframeValueDragOverride = ({
	propStatus,
	schema,
	key,
	frame,
	value,
}: {
	readonly propStatus: CanUpdateSequencePropStatusKeyframed;
	readonly schema: InteractivitySchema;
	readonly key: string;
	readonly frame: number;
	readonly value: unknown;
}): EditorOptimisticValue =>
	Internals.makeKeyframedDragOverride({
		status: propStatus,
		frame,
		value,
		defaultEasing: isSchemaFieldHoldOnly({schema, key})
			? {type: 'step1'}
			: undefined,
	});

const valuesEqual = (left: unknown, right: unknown): boolean => {
	return JSON.stringify(left) === JSON.stringify(right);
};

/**
 * Whether a value typed at a frame of a keyframed prop changes nothing: it
 * equals the value shown there or the value of the keyframe at the frame.
 */
export const isKeyframeValueUnchanged = ({
	propStatus,
	sourceFrame,
	value,
	computedValue,
}: {
	readonly propStatus: CanUpdateSequencePropStatusKeyframed;
	readonly sourceFrame: number;
	readonly value: unknown;
	readonly computedValue: unknown;
}): boolean => {
	const existingKeyframe = propStatus.keyframes.find(
		(keyframe) => keyframe.frame === sourceFrame,
	);
	return (
		valuesEqual(value, computedValue) ||
		(existingKeyframe !== undefined &&
			valuesEqual(value, existingKeyframe.value))
	);
};
