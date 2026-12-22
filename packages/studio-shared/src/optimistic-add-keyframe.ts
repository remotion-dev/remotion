import type {VideoConfigValues} from 'remotion';
import {
	type CanUpdateSequencePropStatus,
	type CanUpdateSequencePropsResponse,
	type InteractivitySchema,
	type InteractivitySchemaField,
} from 'remotion';
import {
	HOLD_KEYFRAME_EASING,
	LINEAR_KEYFRAME_EASING,
} from './keyframe-easing-presets';
import {
	getDefaultKeyframeOutput,
	getKeyframeInterpolationFunction,
	getKeyframeOutputTypeForSchemaField,
	isSchemaFieldHoldOnly,
	isSchemaFieldKeyframable,
} from './keyframe-interpolation-function';
import {updateSourcePropStatus} from './update-source-prop-status';

const findFieldInSchema = (
	schema: InteractivitySchema,
	key: string,
): InteractivitySchemaField | undefined => {
	if (key in schema) {
		return schema[key];
	}

	for (const field of Object.values(schema)) {
		if (field.type !== 'enum') {
			continue;
		}

		for (const variant of Object.values(field.variants)) {
			const found = findFieldInSchema(variant, key);
			if (found) {
				return found;
			}
		}
	}

	return undefined;
};

const getEasingIndexToDuplicate = ({
	insertedKeyframeIndex,
	easingLength,
	keyframeCount,
}: {
	insertedKeyframeIndex: number;
	easingLength: number;
	keyframeCount: number;
}): number | null => {
	const isSplittingExistingSegment =
		insertedKeyframeIndex > 0 && insertedKeyframeIndex < keyframeCount - 1;

	if (!isSplittingExistingSegment || easingLength === 0) {
		return null;
	}

	return Math.min(insertedKeyframeIndex - 1, easingLength - 1);
};

/**
 * The status of a prop after adding a keyframe: a keyframed prop gets the
 * keyframe inserted or replaced, a static prop becomes keyframed.
 */
export const addKeyframeToPropStatus = ({
	status,
	fieldKey,
	frame,
	value,
	schema,
}: {
	status: CanUpdateSequencePropStatus;
	fieldKey: string;
	frame: number;
	value: unknown;
	schema: InteractivitySchema | null;
}): CanUpdateSequencePropStatus => {
	if (status.status === 'keyframed') {
		const defaultEasing = isSchemaFieldHoldOnly({
			schema,
			key: fieldKey,
		})
			? HOLD_KEYFRAME_EASING
			: LINEAR_KEYFRAME_EASING;
		const existingIndex = status.keyframes.findIndex(
			(kf) => kf.frame === frame,
		);
		if (existingIndex !== -1) {
			const updatedKeyframes = status.keyframes.map((keyframe, index) =>
				index === existingIndex ? {frame, value} : keyframe,
			);

			return {
				...status,
				keyframes: updatedKeyframes,
			};
		}

		const keyframes = [...status.keyframes, {frame, value}].sort(
			(first, second) => first.frame - second.frame,
		);
		const easing = [...status.easing];
		const insertedKeyframeIndex = keyframes.findIndex(
			(keyframe) => keyframe.frame === frame,
		);
		const easingIndexToDuplicate = getEasingIndexToDuplicate({
			insertedKeyframeIndex,
			easingLength: easing.length,
			keyframeCount: keyframes.length,
		});
		const easingToDuplicate =
			easingIndexToDuplicate === null
				? defaultEasing
				: easing[easingIndexToDuplicate];
		easing.splice(insertedKeyframeIndex, 0, easingToDuplicate);
		while (easing.length < keyframes.length - 1) {
			easing.push(defaultEasing);
		}

		return {
			...status,
			keyframes,
			easing,
		};
	}

	if (status.status === 'static') {
		const staticValue = status.codeValue ?? value;
		const field = schema ? findFieldInSchema(schema, fieldKey) : undefined;
		const interpolationFunction = getKeyframeInterpolationFunction({
			schema,
			key: fieldKey,
			staticValue,
			newValue: value,
		});
		const defaultOutput = getDefaultKeyframeOutput({schema, key: fieldKey});

		return {
			status: 'keyframed',
			keyframeSyntax:
				field?.type === 'number'
					? (field.keyframeSyntax ?? 'expression')
					: 'expression',
			keyframeDisplayOffsetAdjustment: status.keyframeDisplayOffsetAdjustment,
			...(status.keyframePlaybackRateAdjustment === undefined
				? {}
				: {
						keyframePlaybackRateAdjustment:
							status.keyframePlaybackRateAdjustment,
					}),
			interpolationFunction,
			keyframes: [{frame, value}],
			easing: [],
			clamping: {left: 'clamp', right: 'clamp'},
			posterize: undefined,
			output:
				interpolationFunction === 'interpolateColors' ||
				defaultOutput === null ||
				defaultOutput === 'linear'
					? undefined
					: defaultOutput,
			outputType: getKeyframeOutputTypeForSchemaField({schema, key: fieldKey}),
		};
	}

	return status;
};

const getMissingPropStatus = ({
	schema,
	fieldKey,
}: {
	schema: InteractivitySchema | null;
	fieldKey: string;
}): CanUpdateSequencePropStatus => {
	const field = schema ? findFieldInSchema(schema, fieldKey) : undefined;
	if (field && field.type !== 'hidden' && field.default !== undefined) {
		return {
			status: 'static',
			keyframeDisplayOffsetAdjustment: null,
			codeValue: field.default,
		};
	}

	return {
		status: 'static',
		keyframeDisplayOffsetAdjustment: null,
		codeValue: undefined,
	};
};

export const optimisticAddSequenceKeyframe = ({
	previous,
	videoConfigValues,
	fieldKey,
	frame,
	value,
	schema,
}: {
	previous: CanUpdateSequencePropsResponse;
	videoConfigValues: VideoConfigValues | null;
	fieldKey: string;
	frame: number;
	value: unknown;
	schema?: InteractivitySchema;
}): CanUpdateSequencePropsResponse => {
	if (!previous.canUpdate) {
		return previous;
	}

	if (!isSchemaFieldKeyframable({schema: schema ?? null, key: fieldKey})) {
		return previous;
	}

	const status =
		previous.props[fieldKey] ??
		getMissingPropStatus({schema: schema ?? null, fieldKey});

	return {
		...previous,
		props: {
			...previous.props,
			[fieldKey]: updateSourcePropStatus({
				source: status,
				videoConfigValues,
				update: (evaluatedStatus) =>
					addKeyframeToPropStatus({
						status: evaluatedStatus,
						fieldKey,
						frame,
						value,
						schema: schema ?? null,
					}),
			}),
		},
	};
};

export const optimisticAddEffectKeyframe = ({
	previous,
	videoConfigValues,
	effectIndex,
	fieldKey,
	frame,
	value,
	schema,
}: {
	previous: CanUpdateSequencePropsResponse;
	videoConfigValues: VideoConfigValues | null;
	effectIndex: number;
	fieldKey: string;
	frame: number;
	value: unknown;
	schema?: InteractivitySchema;
}): CanUpdateSequencePropsResponse => {
	if (!previous.canUpdate) {
		return previous;
	}

	if (!isSchemaFieldKeyframable({schema: schema ?? null, key: fieldKey})) {
		return previous;
	}

	const targetIndex = previous.effects.findIndex(
		(e) => e.effectIndex === effectIndex,
	);
	if (targetIndex === -1) {
		return previous;
	}

	const target = previous.effects[targetIndex];
	if (!target.canUpdate) {
		return previous;
	}

	const status =
		target.props[fieldKey] ??
		getMissingPropStatus({schema: schema ?? null, fieldKey});

	const updatedEffect = {
		...target,
		props: {
			...target.props,
			[fieldKey]: updateSourcePropStatus({
				source: status,
				videoConfigValues,
				update: (evaluatedStatus) =>
					addKeyframeToPropStatus({
						status: evaluatedStatus,
						fieldKey,
						frame,
						value,
						schema: schema ?? null,
					}),
			}),
		},
	};

	const effects = [...previous.effects];
	effects[targetIndex] = updatedEffect;

	return {
		...previous,
		effects,
	};
};
