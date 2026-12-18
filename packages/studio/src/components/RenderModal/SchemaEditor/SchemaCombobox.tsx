import React, {useContext} from 'react';
import type {ComboboxValue} from '../../NewComposition/ComboBox';
import {Combobox} from '../../NewComposition/ComboBox';
import {RemotionInput} from '../../NewComposition/RemInput';
import {SchemaReadOnlyContext} from './Fieldset';

export const SchemaCombobox: React.FC<{
	readonly values: ComboboxValue[];
	readonly selectedId: string;
	readonly 'aria-label': string;
}> = ({values, selectedId, 'aria-label': label}) => {
	const readOnly = useContext(SchemaReadOnlyContext);
	if (readOnly) {
		const selected = values.find((option) => option.id === selectedId);
		return (
			<RemotionInput
				aria-label={label}
				value={
					selected?.type === 'item' && typeof selected.label === 'string'
						? selected.label
						: selectedId
				}
				readOnly
				status="ok"
				rightAlign={false}
				small
			/>
		);
	}

	return (
		<Combobox
			values={values}
			selectedId={selectedId}
			aria-label={label}
			size="small"
		/>
	);
};
