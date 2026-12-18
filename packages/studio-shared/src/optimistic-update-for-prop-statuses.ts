import {
	type CanUpdateSequencePropsResponse,
	type CanUpdateSequencePropSource,
	type InteractivitySchema,
} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {withStudioTranslateRestrictions} from './with-studio-translate-restrictions';

export const optimisticUpdateForPropStatuses = ({
	previous,
	fieldKey,
	value,
	defaultValue,
	schema,
}: {
	previous: CanUpdateSequencePropsResponse;
	fieldKey: string;
	value: unknown;
	defaultValue?: string | null;
	schema: InteractivitySchema;
}): CanUpdateSequencePropsResponse => {
	if (!previous.canUpdate) {
		return previous;
	}

	const serializedValue = JSON.stringify(value);
	const optimisticValue =
		defaultValue !== null && defaultValue === serializedValue
			? undefined
			: value;

	const props: Record<string, CanUpdateSequencePropSource> = {
		...previous.props,
		[fieldKey]: {
			status: 'static',
			keyframeDisplayOffsetAdjustment: null,
			codeValue: optimisticValue,
		},
	};

	if (schema[fieldKey]?.type === 'enum') {
		const propsToDelete = NoReactInternals.findPropsToDelete({
			schema,
			key: fieldKey,
			value,
		});
		for (const propToDelete of propsToDelete) {
			delete props[propToDelete];
		}
	}

	return {
		...previous,
		props: withStudioTranslateRestrictions(props),
		effects: previous.effects,
	};
};
