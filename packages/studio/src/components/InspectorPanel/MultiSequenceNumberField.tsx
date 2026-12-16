import {parseEditorTranslate, serializeEditorTranslate} from '@remotion/sdk';
import React, {useRef, useState} from 'react';
import {noop} from '../../helpers/noop';
import type {
	SchemaFieldInfo,
	TimelineFieldOnDragEnd,
} from '../../helpers/timeline-layout';
import {InputDragger} from '../NewComposition/InputDragger';
import {formatTimelineFieldValueForDisplay} from '../Timeline/timeline-field-display-utils';
import {
	getDecimalPlaces,
	getTimelineDisplayDecimalPlaces,
	roundToDecimalPlaces,
} from '../Timeline/timeline-field-utils';
import {useTimelineFieldEdit} from '../Timeline/use-timeline-field-edit';

const NumericAxis: React.FC<{
	readonly field: SchemaFieldInfo;
	readonly values: unknown[];
	readonly forceMixed: boolean;
	readonly inherited: boolean;
	readonly axis: 0 | 1 | 2 | null;
	readonly onPreview: (values: unknown[]) => void;
	readonly onSave: (values: unknown[]) => Promise<void>;
	readonly onClear: TimelineFieldOnDragEnd;
}> = ({
	field,
	values,
	forceMixed,
	inherited,
	axis,
	onPreview,
	onSave,
	onClear,
}) => {
	const [dragValue, setDragValue] = useState<number | null>(null);
	const {markEdit, finishEdit} = useTimelineFieldEdit();
	const initialValues = useRef<unknown[] | null>(null);
	const coordinates = values.map((value) =>
		axis === null
			? Number(value)
			: (parseEditorTranslate(String(value))[axis] ?? 0),
	);
	const mixed =
		forceMixed || coordinates.some((value) => value !== coordinates[0]);
	const schema = field.fieldSchema;
	const step = 'step' in schema ? (schema.step ?? 1) : 1;
	const decimalPlaces = getTimelineDisplayDecimalPlaces({
		defaultDecimalPlaces: 1,
		step,
	});
	const min = schema.type === 'number' ? (schema.min ?? -Infinity) : -Infinity;
	const max = schema.type === 'number' ? (schema.max ?? Infinity) : Infinity;
	const nextValues = (value: number, source: 'input' | 'drag') => {
		const baseline = initialValues.current ?? values;
		const first =
			axis === null
				? Number(baseline[0])
				: (parseEditorTranslate(String(baseline[0]))[axis] ?? 0);
		return baseline.map((original) => {
			const coordinatesForValue =
				axis === null ? null : parseEditorTranslate(String(original));
			const current =
				coordinatesForValue === null || axis === null
					? Number(original)
					: (coordinatesForValue[axis] ?? 0);
			const next = Math.min(
				max,
				Math.max(
					min,
					source === 'drag'
						? roundToDecimalPlaces(
								current + value - first,
								Math.max(
									getDecimalPlaces(current),
									getDecimalPlaces(value),
									getDecimalPlaces(first),
								),
							)
						: value,
				),
			);
			if (coordinatesForValue === null || axis === null) {
				return next;
			}

			const [x, y, z] = coordinatesForValue;
			return serializeEditorTranslate({
				translate: [
					axis === 0 ? next : x,
					axis === 1 ? next : y,
					axis === 2 ? next : z,
				],
				decimalPlaces,
			});
		});
	};

	const clear = () => {
		markEdit();
		initialValues.current = null;
		setDragValue(null);
		onClear('cancel');
	};

	return (
		<span
			onKeyDownCapture={(event) => {
				if (event.key === 'Escape') {
					clear();
				}
			}}
			onPointerCancelCapture={clear}
			onBlurCapture={(event) => {
				if (
					event.target instanceof HTMLInputElement &&
					event.target.value.trim() === ''
				) {
					clear();
				}
			}}
		>
			<InputDragger
				onValueChangeCancel={clear}
				type="number"
				aria-description="Type to set all values; drag to adjust each value"
				value={dragValue ?? coordinates[0]}
				aria-label={
					axis === null
						? (field.description ?? field.key)
						: `Offset ${['X', 'Y', 'Z'][axis]}`
				}
				status="ok"
				small
				rightAlign={false}
				min={min}
				max={max}
				step={step}
				allowStepMismatch
				integerOnly={schema.type === 'number' && schema.integer === true}
				snapToStep={axis === null}
				dragDecimalPlaces={decimalPlaces}
				dragSensitivity={axis === null ? 1 : 3}
				buttonStyle={{paddingLeft: 0}}
				style={{width: 70}}
				formatter={(value) => {
					if (mixed && dragValue === null) {
						return 'Mixed';
					}

					const formatted = formatTimelineFieldValueForDisplay({
						fieldSchema: schema,
						value,
					});
					return inherited && dragValue === null
						? `Default (${formatted})`
						: formatted;
				}}
				onTextChange={noop}
				onValueChange={(value, source) => {
					markEdit();
					initialValues.current ??= values;
					setDragValue(value);
					onPreview(nextValues(value, source));
				}}
				onValueChangeEnd={(value, source) => {
					if (initialValues.current === null) {
						return;
					}

					const next = nextValues(value, source);
					initialValues.current = null;
					finishEdit(onSave(next), () => {
						setDragValue(null);
						onClear('commit');
					});
				}}
			/>
		</span>
	);
};

export const MultiSequenceNumberField: React.FC<{
	readonly field: SchemaFieldInfo;
	readonly values: unknown[];
	readonly forceMixed: boolean;
	readonly inherited: boolean;
	readonly onPreview: (values: unknown[]) => void;
	readonly onSave: (values: unknown[]) => Promise<void>;
	readonly onClear: TimelineFieldOnDragEnd;
}> = (props) => {
	const axes: (0 | 1 | 2 | null)[] =
		props.field.typeName === 'translate'
			? props.values.some(
					(value) => parseEditorTranslate(String(value))[2] !== null,
				)
				? [0, 1, 2]
				: [0, 1]
			: [null];
	return (
		<span style={{display: 'flex', gap: 4}}>
			{axes.map((axis) => (
				<NumericAxis key={axis ?? 'value'} {...props} axis={axis} />
			))}
		</span>
	);
};
