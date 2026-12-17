import {getStylePropertyLonghandKeys} from '@remotion/studio-shared';
import type {
	CanUpdateSequencePropStatus,
	InteractivitySchema,
	InteractivitySchemaField,
	SequencePropsSubscriptionKey,
} from 'remotion';
import {Internals} from 'remotion';

export type SequencePropResetChange = {
	readonly fileName: string;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly fieldKey: string;
	readonly value: unknown;
	readonly defaultValue: string | null;
	readonly schema: InteractivitySchema;
};

export const isVisibleFieldSchema = (
	fieldSchema: InteractivitySchemaField | undefined,
): fieldSchema is Exclude<InteractivitySchemaField, {type: 'hidden'}> =>
	fieldSchema !== undefined && fieldSchema.type !== 'hidden';

export const getDefaultValue = (
	fieldSchema: Exclude<InteractivitySchemaField, {type: 'hidden'}>,
) =>
	fieldSchema.default !== undefined
		? JSON.stringify(fieldSchema.default)
		: null;

export const getPropEditDefaultValue = (
	fieldSchema: Exclude<InteractivitySchemaField, {type: 'hidden'}>,
) =>
	fieldSchema.type === 'string' || fieldSchema.type === 'text-content'
		? null
		: getDefaultValue(fieldSchema);

export const isUnchangedPropEdit = ({
	value,
	codeValue,
	defaultValue,
}: {
	readonly value: unknown;
	readonly codeValue: unknown;
	readonly defaultValue: string | null;
}) => {
	const stringifiedValue = JSON.stringify(value);

	if (value === codeValue) {
		return true;
	}

	return defaultValue === stringifiedValue && codeValue === undefined;
};

const isNonDefaultCodeValue = ({
	propStatus,
	defaultValue,
}: {
	readonly propStatus: unknown;
	readonly defaultValue: unknown;
}) =>
	JSON.stringify(propStatus ?? defaultValue) !== JSON.stringify(defaultValue);

export const isResettablePropStatus = ({
	propStatus,
	defaultValue,
	canResetToUndefined,
}: {
	readonly propStatus: CanUpdateSequencePropStatus | null | undefined;
	readonly defaultValue: unknown;
	readonly canResetToUndefined: boolean;
}) => {
	if (!propStatus) {
		return false;
	}

	if (defaultValue === undefined) {
		return (
			canResetToUndefined &&
			propStatus.status === 'static' &&
			propStatus.codeValue !== undefined
		);
	}

	if (propStatus.status === 'keyframed') {
		return true;
	}

	if (propStatus.status === 'computed') {
		return false;
	}

	return isNonDefaultCodeValue({
		propStatus: propStatus.codeValue,
		defaultValue,
	});
};

export const canShowPropReset = ({
	propStatus,
	defaultValue,
	canResetToUndefined,
}: {
	readonly propStatus: CanUpdateSequencePropStatus | null;
	readonly defaultValue: unknown;
	readonly canResetToUndefined: boolean;
}) =>
	propStatus !== null &&
	propStatus.status !== 'computed' &&
	(defaultValue !== undefined || canResetToUndefined);

export const getSequencePropResetChanges = ({
	fileName,
	nodePath,
	fieldKey,
	value,
	defaultValue,
	schema,
}: {
	readonly fileName: string;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly fieldKey: string;
	readonly value: unknown;
	readonly defaultValue: string | null;
	readonly schema: InteractivitySchema;
}): SequencePropResetChange[] => {
	const flatSchema = Internals.getFlatSchemaWithAllKeys(schema);
	const longhandChanges = getStylePropertyLonghandKeys(fieldKey).flatMap(
		(longhandKey): SequencePropResetChange[] => {
			const fieldSchema = flatSchema[longhandKey];
			if (!isVisibleFieldSchema(fieldSchema)) {
				return [];
			}

			return [
				{
					fileName,
					nodePath,
					fieldKey: longhandKey,
					value: fieldSchema.default,
					defaultValue: getDefaultValue(fieldSchema),
					schema,
				},
			];
		},
	);

	return [
		{fileName, nodePath, fieldKey, value, defaultValue, schema},
		...longhandChanges,
	];
};
