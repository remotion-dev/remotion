import {getStylePropertyLonghandKeys} from '@remotion/studio-shared';
import type {
	CanUpdateSequencePropStatus,
	InteractivitySchema,
	InteractivitySchemaField,
} from 'remotion';
import {Internals} from 'remotion';

type VisibleField = Exclude<InteractivitySchemaField, {type: 'hidden'}>;

/**
 * The new value of a prop, as `updateNodeProps()` and `updateEffectProps()`
 * from @remotion/codemods accept it. Plain data.
 */
export type EditorPropUpdate = {
	/** The interactivity schema key in dot notation, e.g. `style.opacity`. */
	readonly key: string;
	/** `undefined` together with the default `null` removes the prop. */
	readonly value: unknown;
	/** The prop is removed when `value` equals it. `null` keeps the prop in the source. */
	readonly defaultValue: unknown;
	/** Whether keyframes inside the element have to move, because its speed changes. */
	readonly retimeKeyframes: boolean;
};

/** What typing or picking a value for a prop writes. */
export type EditorPropEdit = {
	readonly update: EditorPropUpdate;
	/** Whether the element already has this value. The update can still remove a written default. */
	readonly unchanged: boolean;
};

/** What resetting a prop to its default writes. */
export type EditorPropReset =
	| {
			readonly canReset: true;
			/** The prop itself comes first. */
			readonly updates: EditorPropUpdate[];
	  }
	| {
			readonly canReset: false;
			readonly reason:
				| 'source-unknown'
				| 'computed'
				| 'no-default'
				| 'keyframed'
				| 'already-default';
	  };

const getUpdate = ({
	key,
	value,
	defaultValue,
}: {
	readonly key: string;
	readonly value: unknown;
	readonly defaultValue: unknown;
}): EditorPropUpdate => ({
	key,
	value,
	defaultValue: defaultValue ?? null,
	retimeKeyframes: key === 'playbackRate',
});

/** Determines how a new value of a static prop is written into the source. */
export const getEditorPropEdit = ({
	field,
	key,
	propStatus,
	value,
}: {
	/** The schema field that is shown. Enum variants can use the same key for different fields. */
	readonly field: VisibleField;
	readonly key: string;
	readonly propStatus: Extract<CanUpdateSequencePropStatus, {status: 'static'}>;
	/** `undefined` removes the prop. */
	readonly value: unknown;
}): EditorPropEdit => {
	const {codeValue} = propStatus;
	if (value === undefined) {
		return {
			update: getUpdate({
				key,
				value: field.default ?? undefined,
				defaultValue: field.default,
			}),
			unchanged: codeValue === undefined,
		};
	}

	// Typed text stays in the source, also if it equals the default.
	const keepsDefault = field.type === 'string' || field.type === 'text-content';
	return {
		update: getUpdate({
			key,
			value,
			defaultValue: keepsDefault ? null : field.default,
		}),
		unchanged:
			value === codeValue ||
			(codeValue === undefined &&
				!keepsDefault &&
				JSON.stringify(value) === JSON.stringify(field.default)),
	};
};

/** Determines whether a prop can be reset to its default, and what that writes into the source. */
export const getEditorPropReset = ({
	schema,
	field,
	key,
	propStatus,
}: {
	/** The schema of the element or the effect. */
	readonly schema: InteractivitySchema;
	/** The schema field that is shown. Enum variants can use the same key for different fields. */
	readonly field: VisibleField;
	readonly key: string;
	/** `null` if the source is not known. */
	readonly propStatus: CanUpdateSequencePropStatus | null;
}): EditorPropReset => {
	if (propStatus === null) {
		return {canReset: false, reason: 'source-unknown'};
	}

	if (propStatus.status === 'computed') {
		return {canReset: false, reason: 'computed'};
	}

	if (field.default === undefined) {
		// Without a value, `premountFor` inherits the default of the preview.
		if (key !== 'premountFor') {
			return {canReset: false, reason: 'no-default'};
		}

		if (propStatus.status === 'keyframed') {
			return {canReset: false, reason: 'keyframed'};
		}
	}

	if (
		propStatus.status === 'static' &&
		(propStatus.codeValue === undefined ||
			(field.default !== undefined &&
				JSON.stringify(propStatus.codeValue ?? field.default) ===
					JSON.stringify(field.default)))
	) {
		return {canReset: false, reason: 'already-default'};
	}

	const flatSchema = Internals.getFlatSchemaWithAllKeys(schema);
	return {
		canReset: true,
		updates: [
			getUpdate({key, value: field.default, defaultValue: field.default}),
			...getStylePropertyLonghandKeys(key).flatMap((longhandKey) => {
				const longhand = flatSchema[longhandKey];
				return longhand === undefined || longhand.type === 'hidden'
					? []
					: [
							getUpdate({
								key: longhandKey,
								value: longhand.default,
								defaultValue: longhand.default,
							}),
						];
			}),
		],
	};
};
