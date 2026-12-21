import React, {useCallback, useEffect, useMemo, useRef} from 'react';
import {useContext} from 'react';
import type {SerializedJSONWithCustomFields} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {FAIL_COLOR} from '../../helpers/colors';
import {Button} from '../Button';
import {Flex, Row, Spacing} from '../layout';
import {RemTextarea} from '../NewComposition/RemTextarea';
import {ValidationMessage} from '../NewComposition/ValidationMessage';
import type {State} from './DataEditor';
import {deepEqual} from './SchemaEditor/deep-equal';
import type {AnyZodSchema} from './SchemaEditor/zod-schema-type';
import {zodSafeParse} from './SchemaEditor/zod-schema-type';
import {ZodErrorMessages} from './SchemaEditor/ZodErrorMessages';

const style: React.CSSProperties = {
	fontFamily: 'monospace',
	flex: 1,
};

const inspectorStyle: React.CSSProperties = {
	fontFamily: 'monospace',
	boxSizing: 'border-box',
	flex: 'none',
	fontSize: 11,
	lineHeight: '15px',
	minHeight: 220,
	overflowY: 'hidden',
	...({
		fieldSizing: 'content',
	} satisfies React.CSSProperties & {fieldSizing: 'content'}),
};

const scrollable: React.CSSProperties = {
	padding: '8px 12px',
	display: 'flex',
	flexDirection: 'column',
	flex: 1,
};

const inspectorScrollable: React.CSSProperties = {
	...scrollable,
	flex: 'none',
};

const parseJS = (
	value: Record<string, unknown>,
	schema: AnyZodSchema,
): State => {
	try {
		const {serializedString} = NoReactInternals.serializeJSONWithSpecialTypes(
			{data: value, indent: 2, staticBase: window.remotion_staticBase},
			true,
		);
		const zodValidation = zodSafeParse(schema, value);
		return {
			str: serializedString,
			value,
			validJSON: true,
			zodValidation,
		};
	} catch (e) {
		return {
			str: JSON.stringify(value, null, 2),
			validJSON: false,
			error: (e as Error).message,
		};
	}
};

const parseJSON = (str: string, schema: AnyZodSchema): State => {
	try {
		const value = NoReactInternals.deserializeJSONWithSpecialTypes(str, true);
		const zodValidation = zodSafeParse(schema, value);
		return {str, value, validJSON: true, zodValidation};
	} catch (e) {
		return {str, validJSON: false, error: (e as Error).message};
	}
};

export const RenderModalJSONPropsEditor: React.FC<{
	readonly readOnly: boolean;
	readonly value: unknown;
	readonly setValue: React.Dispatch<
		React.SetStateAction<Record<string, unknown>>
	>;
	readonly onSave: () => void;
	readonly serializedJSON: SerializedJSONWithCustomFields | null;
	readonly defaultProps: Record<string, unknown>;
	readonly schema: AnyZodSchema;
	readonly compositionId: string;
	readonly layout?: 'default' | 'inspector';
}> = ({
	readOnly,
	setValue,
	value,
	defaultProps,
	onSave,
	serializedJSON,
	schema,
	compositionId,
	layout = 'default',
}) => {
	if (serializedJSON === null) {
		throw new Error('expecting serializedJSON to be defined');
	}

	const {subscribeToEvent} = useContext(StudioServerConnectionCtx);

	const [localValue, setLocalValue] = React.useState<State>(() => {
		return parseJSON(serializedJSON.serializedString, schema);
	});
	const previousValue = useRef({compositionId, value});
	// Saving does not hot-reload the file, so the defaultProps prop can be
	// older than the saved props. Track edits since the last save instead.
	const hasUnsavedEdit = useRef(false);

	useEffect(() => {
		const unsub = subscribeToEvent('default-props-updatable-changed', (e) => {
			if (e.type !== 'default-props-updatable-changed') {
				return;
			}

			if (e.compositionId !== compositionId) {
				return;
			}

			const {result} = e;
			if (result.canUpdate) {
				const deserialized = NoReactInternals.deserializeJSONWithSpecialTypes<
					Record<string, unknown>
				>(JSON.stringify(result.currentDefaultProps), true);
				if (deepEqual(deserialized, value)) return;
				const nextState = parseJS(deserialized, schema);
				setLocalValue(nextState);
			}
		});

		return () => {
			unsub();
		};
	}, [subscribeToEvent, compositionId, schema, value]);

	useEffect(() => {
		if (
			previousValue.current.compositionId === compositionId &&
			deepEqual(previousValue.current.value, value)
		)
			return;
		previousValue.current = {compositionId, value};
		setLocalValue((prev) => {
			if (prev.validJSON && deepEqual(value, prev.value)) {
				return prev;
			}

			return parseJS(value as Record<string, unknown>, schema);
		});
	}, [value, schema, compositionId]);

	const onPretty = useCallback(() => {
		if (!localValue.validJSON) {
			return;
		}

		const parsed = JSON.parse(localValue.str);
		setLocalValue({...localValue, str: JSON.stringify(parsed, null, 2)});
	}, [localValue, setLocalValue]);

	const onChange: React.ChangeEventHandler<HTMLTextAreaElement> = useCallback(
		(e) => {
			const parsed = parseJSON(e.target.value, schema);
			setLocalValue(parsed);
			if (parsed.validJSON && parsed.zodValidation.success) {
				hasUnsavedEdit.current = true;
				setValue(parsed.value);
			}
		},
		[schema, setValue],
	);

	const hasError = useMemo(() => {
		return !localValue.validJSON || !localValue.zodValidation.success;
	}, [localValue]);

	const hasChanged = useMemo(() => {
		return !deepEqual(value, defaultProps);
	}, [defaultProps, value]);

	const onQuickSave = useCallback(() => {
		if (hasUnsavedEdit.current && !hasError) {
			hasUnsavedEdit.current = false;
			onSave();
		}
	}, [hasError, onSave]);

	// If schema is changed in code
	useEffect(() => {
		setLocalValue((v) => parseJSON(v.str, schema));
	}, [schema]);

	const reset = useCallback(() => {
		setValue(defaultProps);
		setLocalValue(parseJS(defaultProps, schema));
	}, [defaultProps, schema, setValue]);

	const textAreaStyle: React.CSSProperties = useMemo(() => {
		const baseStyle = layout === 'inspector' ? inspectorStyle : style;
		if (!hasError) {
			return baseStyle;
		}

		return {
			...baseStyle,
			borderColor: FAIL_COLOR,
		};
	}, [hasError, layout]);
	const buttonSize = layout === 'inspector' ? 'condensed' : 'default';

	return (
		<div style={layout === 'inspector' ? inspectorScrollable : scrollable}>
			<RemTextarea
				aria-label="Input props JSON"
				readOnly={readOnly}
				indentWithTab={!readOnly}
				onChange={readOnly ? undefined : onChange}
				onBlur={readOnly ? undefined : onQuickSave}
				value={localValue.str}
				status={localValue.validJSON ? 'ok' : 'error'}
				style={textAreaStyle}
				small={layout === 'inspector'}
			/>
			<Spacing y={1} />
			<div data-testid="json-props-error">
				{localValue.validJSON === false ? (
					<ValidationMessage
						align="flex-start"
						message={localValue.error}
						type="error"
						size={layout === 'inspector' ? 'compact' : 'default'}
					/>
				) : localValue.zodValidation.success === false ? (
					<ZodErrorMessages
						zodValidationResult={localValue.zodValidation}
						viewTab="json"
						size={layout === 'inspector' ? 'compact' : 'default'}
					/>
				) : null}
			</div>
			{readOnly ? null : (
				<>
					<Spacing y={1} />
					<Row>
						<Button
							disabled={!(hasChanged || !localValue.validJSON)}
							onClick={reset}
							size={buttonSize}
						>
							Reset
						</Button>
						<Flex />
						<Button
							disabled={!localValue.validJSON}
							onClick={onPretty}
							size={buttonSize}
						>
							Format
						</Button>
						<Spacing x={1} />
					</Row>
				</>
			)}
		</div>
	);
};
