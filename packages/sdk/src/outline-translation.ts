import type {
	CanUpdateSequencePropStatus,
	DragOverrideValue,
	InteractivitySchema,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {Internals} from 'remotion';
import {getKeyframeDisplayOffset} from './keyframe-frames';
import {
	editorTranslateFieldKey,
	type CanvasOutlineTranslatePropStatus,
	type CanvasOutlineTranslateTarget,
} from './outline-translate-drag';

/** Whether a layer can be moved, and if not, why. */
export type CanvasOutlineTranslation<
	Target extends CanvasOutlineTranslateTarget = CanvasOutlineTranslateTarget,
> =
	| {readonly type: 'no-translate-control'}
	| {readonly type: 'loading'}
	| {readonly type: 'computed'}
	| {readonly type: 'unsupported-keyframes'}
	| {readonly type: 'editable'; readonly target: Target};

export const getSelectedOutlineActiveSchema = ({
	schema,
	currentRuntimeValueDotNotation,
	dragOverrides,
	propStatus,
	frame,
}: {
	readonly schema: InteractivitySchema;
	readonly currentRuntimeValueDotNotation: Record<string, unknown>;
	readonly dragOverrides: Record<string, DragOverrideValue>;
	readonly propStatus: Record<string, CanUpdateSequencePropStatus> | undefined;
	readonly frame: number | null;
}): InteractivitySchema => {
	const {merged: valuesDotNotation} =
		Internals.computeEffectiveSchemaValuesDotNotation({
			schema,
			currentValue: currentRuntimeValueDotNotation,
			overrideValues: dragOverrides,
			propStatus,
			frame,
		});

	return Internals.flattenActiveSchema(schema, (key) => valuesDotNotation[key]);
};

export const getCanvasOutlineTranslation = ({
	activeSchema,
	controls,
	keyframeDisplayOffset,
	keyframePlaybackRate,
	nodePath,
	propStatuses,
	runtimeValues,
}: {
	/** The fields that apply to the current values, see `getSelectedOutlineActiveSchema()`. */
	readonly activeSchema: InteractivitySchema | null;
	readonly controls: TSequence['controls'];
	readonly keyframeDisplayOffset: number;
	readonly keyframePlaybackRate: number;
	/** The source node registered with `setSequenceNodePaths()`. */
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly propStatuses:
		| Record<string, CanUpdateSequencePropStatus>
		| undefined;
	readonly runtimeValues: Readonly<Record<string, unknown>>;
}): CanvasOutlineTranslation<
	CanvasOutlineTranslateTarget & {
		readonly propStatus: CanvasOutlineTranslatePropStatus;
	}
> => {
	const fieldSchema = activeSchema?.[editorTranslateFieldKey];
	const propStatus = propStatuses?.[editorTranslateFieldKey];

	if (controls === null || fieldSchema?.type !== 'translate') {
		return {type: 'no-translate-control'};
	}

	if (propStatus === undefined) {
		return {type: 'loading'};
	}

	switch (propStatus.status) {
		case 'computed':
			return {type: 'computed'};
		case 'keyframed':
			switch (propStatus.interpolationFunction) {
				case 'interpolateColors':
				case 'interpolatePaths':
					return {type: 'unsupported-keyframes'};
				case 'interpolate':
					break;
				default:
					throw new Error(
						`Unexpected interpolation: ${propStatus.interpolationFunction satisfies never}`,
					);
			}

			break;
		case 'static':
			break;
		default:
			throw new Error(
				`Unexpected position status: ${propStatus satisfies never}`,
			);
	}

	return {
		type: 'editable',
		target: {
			propStatus,
			fieldDefault: fieldSchema.default,
			runtimeValue: runtimeValues[editorTranslateFieldKey],
			keyframePlaybackRate,
			keyframeDisplayOffset: getKeyframeDisplayOffset({
				propStatus,
				keyframeDisplayOffset,
				keyframePlaybackRate,
			}),
			nodePath,
			schema: controls.schema,
		},
	};
};

/** Instances of one source node share a value, so only the first one is moved. */
export const getEditableOutlineDragTargets = <
	Target extends CanvasOutlineTranslateTarget,
>(
	targets: readonly {
		readonly translation:
			| CanvasOutlineTranslation<Target>
			| {readonly type: 'not-connected' | 'interactivity-disabled'};
	}[],
): Target[] => {
	const dragTargets = new Map<string, Target>();
	for (const {translation} of targets) {
		if (translation.type !== 'editable') {
			continue;
		}

		const {target} = translation;
		const sourceNodeKey = Internals.makeSequencePropsSubscriptionKey(
			target.nodePath,
		);
		if (!dragTargets.has(sourceNodeKey)) {
			dragTargets.set(sourceNodeKey, target);
		}
	}

	return [...dragTargets.values()];
};
