import type {
	CanUpdateSequencePropStatus,
	DragOverrideValue,
	InteractivitySchema,
} from 'remotion';
import {Internals} from 'remotion';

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
