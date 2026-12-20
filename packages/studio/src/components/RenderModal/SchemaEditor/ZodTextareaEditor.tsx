import React, {useContext, useCallback, useRef} from 'react';
import {
	useZodIfPossible,
	useZodTypesIfPossible,
} from '../../get-zod-if-possible';
import {RemTextarea} from '../../NewComposition/RemTextarea';
import {Fieldset, SchemaReadOnlyContext} from './Fieldset';
import {SchemaLabel} from './SchemaLabel';
import type {AnyZodSchema} from './zod-schema-type';
import {zodSafeParse, getUserFacingDescription} from './zod-schema-type';
import type {JSONPath} from './zod-types';
import {ZodFieldValidation} from './ZodFieldValidation';
import type {UpdaterFunction} from './ZodSwitch';

const fullWidth: React.CSSProperties = {
	width: '100%',
};

const textareaStyle: React.CSSProperties = {
	resize: 'vertical',
	minHeight: 100,
};

export const ZodTextareaEditor: React.FC<{
	readonly schema: AnyZodSchema;
	readonly jsonPath: JSONPath;
	readonly value: string;
	readonly setValue: UpdaterFunction<string>;
	readonly onRemove: null | (() => void);
	readonly mayPad: boolean;
}> = ({jsonPath, value, setValue, schema, onRemove, mayPad}) => {
	const readOnly = useContext(SchemaReadOnlyContext);
	const valueOnFocus = useRef(value);
	const z = useZodIfPossible();
	if (!z) {
		throw new Error('expected zod');
	}

	const zodTypes = useZodTypesIfPossible();
	if (!zodTypes) {
		throw new Error('expected zod textarea');
	}

	const onChange: React.ChangeEventHandler<HTMLTextAreaElement> = useCallback(
		(e) => {
			setValue(() => e.target.value, {shouldSave: false});
		},
		[setValue],
	);

	const onFocus: React.FocusEventHandler<HTMLTextAreaElement> =
		useCallback(() => {
			valueOnFocus.current = value;
		}, [value]);

	const onBlur: React.FocusEventHandler<HTMLTextAreaElement> =
		useCallback(() => {
			if (valueOnFocus.current === value) {
				return;
			}

			setValue(() => value, {shouldSave: true});
		}, [setValue, value]);

	const zodValidation = React.useMemo(
		() => zodSafeParse(schema, value),
		[schema, value],
	);

	return (
		<Fieldset shouldPad={mayPad}>
			<SchemaLabel
				handleClick={null}
				jsonPath={jsonPath}
				onRemove={onRemove}
				valid={zodValidation.success}
				suffix={null}
				description={getUserFacingDescription(schema)}
			/>
			<div style={fullWidth}>
				<RemTextarea
					readOnly={readOnly}
					aria-label={jsonPath.join('.')}
					indentWithTab={false}
					onChange={onChange}
					onFocus={onFocus}
					onBlur={onBlur}
					value={value}
					status={zodValidation ? 'ok' : 'error'}
					placeholder={jsonPath.join('.')}
					name={jsonPath.join('.')}
					style={textareaStyle}
					small
				/>
				<ZodFieldValidation path={jsonPath} zodValidation={zodValidation} />
			</div>
		</Fieldset>
	);
};
