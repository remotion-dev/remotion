import React, {useCallback, useContext, useMemo, useState} from 'react';
import type {CanUpdateSequencePropStatusStatic} from 'remotion';
import type {
	SchemaFieldInfo,
	TimelineFieldOnDragEnd,
	TimelineFieldOnDragValueChange,
	TimelineFieldOnSave,
} from '../../helpers/timeline-layout';
import {InputDragger} from '../NewComposition/InputDragger';
import {
	axisGapStyle,
	axisRowStyle,
	firstAxisStyle,
	nextAxisStyle,
} from './timeline-axis-layout';
import {formatTimelineFieldValueForDisplay} from './timeline-field-display-utils';
import {
	getTimelineDisplayDecimalPlaces,
	normalizeTimelineNumber,
} from './timeline-field-utils';
import {UnsupportedStatus} from './TimelineSchemaField';
import {
	parseTransformOrigin,
	parseTransformOriginZ,
	parsedTransformOriginToPercent,
	serializeTransformOrigin,
	transformOriginPercentToUv,
} from './transform-origin-utils';
import {Transform3DModeContext} from './Transform3DModeContext';
import {useTimelineFieldEdit} from './use-timeline-field-edit';

export const TimelineTransformOriginField: React.FC<{
	readonly field: SchemaFieldInfo;
	readonly propStatus: CanUpdateSequencePropStatusStatic;
	readonly effectiveValue: unknown;
	readonly onSave: TimelineFieldOnSave;
	readonly onDragValueChange: TimelineFieldOnDragValueChange;
	readonly onDragEnd: TimelineFieldOnDragEnd;
}> = ({
	field,
	propStatus,
	effectiveValue,
	onSave,
	onDragValueChange,
	onDragEnd,
}) => {
	const {markEdit, finishEdit} = useTimelineFieldEdit();
	const [dragX, setDragX] = useState<number | null>(null);
	const [dragY, setDragY] = useState<number | null>(null);
	const [dragZ, setDragZ] = useState<number | null>(null);
	const transform3DMode = useContext(Transform3DModeContext);

	const parsed = useMemo(
		() => parseTransformOrigin(effectiveValue),
		[effectiveValue],
	);
	const percent = useMemo(
		() => (parsed === null ? null : parsedTransformOriginToPercent(parsed)),
		[parsed],
	);
	const parsedZ = useMemo(
		() =>
			parsed?.z === null || parsed?.z === undefined
				? null
				: parseTransformOriginZ(parsed.z),
		[parsed?.z],
	);
	const show3D = transform3DMode || (parsedZ !== null && parsedZ.value !== 0);

	const saved = useMemo(
		() => parseTransformOrigin(propStatus.codeValue ?? '50% 50%'),
		[propStatus.codeValue],
	);
	const savedPercent = useMemo(
		() => (saved === null ? null : parsedTransformOriginToPercent(saved)),
		[saved],
	);
	const savedZ = saved?.z ?? null;
	const savedZValue =
		savedZ === null ? 0 : (parseTransformOriginZ(savedZ)?.value ?? 0);

	const configuredStep =
		field.fieldSchema.type === 'transform-origin'
			? field.fieldSchema.step
			: undefined;
	const step = configuredStep ?? 1;

	const decimalPlaces = useMemo(
		() =>
			getTimelineDisplayDecimalPlaces({
				defaultDecimalPlaces: 2,
				step: configuredStep,
			}),
		[configuredStep],
	);

	const formatter = useCallback(
		(v: number | string) => {
			return formatTimelineFieldValueForDisplay({
				fieldSchema: field.fieldSchema,
				value: v,
			});
		},
		[field.fieldSchema],
	);

	const serialize = useCallback(
		(x: number, y: number, z = parsed?.z ?? null) => {
			return serializeTransformOrigin({
				uv: transformOriginPercentToUv([x, y]),
				z,
				decimalPlaces,
			});
		},
		[decimalPlaces, parsed?.z],
	);
	const serializeZ = useCallback(
		(value: number) => {
			return `${normalizeTimelineNumber(value)}${parsedZ?.unit ?? 'px'}`;
		},
		[parsedZ?.unit],
	);

	const onValueChangeCancel = useCallback(() => {
		markEdit();
		setDragX(null);
		setDragY(null);
		setDragZ(null);
		onDragEnd('cancel');
	}, [markEdit, onDragEnd]);

	const onXChange = useCallback(
		(newVal: number) => {
			markEdit();
			if (percent === null) {
				return;
			}

			setDragX(newVal);
			const currentY = dragY ?? percent[1];
			onDragValueChange(serialize(newVal, currentY));
		},
		[dragY, onDragValueChange, percent, serialize, markEdit],
	);

	const onXChangeEnd = useCallback(
		(newVal: number) => {
			markEdit();
			if (percent === null) {
				return;
			}

			const currentY = dragY ?? percent[1];
			if (
				savedPercent === null ||
				newVal !== savedPercent[0] ||
				currentY !== savedPercent[1] ||
				(parsed?.z ?? null) !== savedZ
			) {
				finishEdit(onSave(serialize(newVal, currentY)), () => {
					setDragX(null);
					onDragEnd('commit');
				});
			} else {
				setDragX(null);
				onDragEnd('cancel');
			}
		},
		[
			dragY,
			onDragEnd,
			onSave,
			parsed?.z,
			percent,
			savedPercent,
			savedZ,
			serialize,
			markEdit,
			finishEdit,
		],
	);

	const onXTextChange = useCallback(
		(newVal: string) => {
			if (percent === null) {
				return;
			}

			const parsedValue = Number(newVal);
			if (!Number.isNaN(parsedValue)) {
				const currentY = dragY ?? percent[1];
				const value = serialize(parsedValue, currentY);
				if (value !== propStatus.codeValue) {
					markEdit();
					setDragX(parsedValue);
					finishEdit(onSave(value), () => {
						setDragX(null);
					});
				}
			}
		},
		[
			dragY,
			onSave,
			percent,
			propStatus.codeValue,
			serialize,
			markEdit,
			finishEdit,
		],
	);

	const onYChange = useCallback(
		(newVal: number) => {
			markEdit();
			if (percent === null) {
				return;
			}

			setDragY(newVal);
			const currentX = dragX ?? percent[0];
			onDragValueChange(serialize(currentX, newVal));
		},
		[dragX, onDragValueChange, percent, serialize, markEdit],
	);

	const onYChangeEnd = useCallback(
		(newVal: number) => {
			markEdit();
			if (percent === null) {
				return;
			}

			const currentX = dragX ?? percent[0];
			if (
				savedPercent === null ||
				currentX !== savedPercent[0] ||
				newVal !== savedPercent[1] ||
				(parsed?.z ?? null) !== savedZ
			) {
				finishEdit(onSave(serialize(currentX, newVal)), () => {
					setDragY(null);
					onDragEnd('commit');
				});
			} else {
				setDragY(null);
				onDragEnd('cancel');
			}
		},
		[
			dragX,
			onDragEnd,
			onSave,
			parsed?.z,
			percent,
			savedPercent,
			savedZ,
			serialize,
			markEdit,
			finishEdit,
		],
	);

	const onYTextChange = useCallback(
		(newVal: string) => {
			if (percent === null) {
				return;
			}

			const parsedValue = Number(newVal);
			if (!Number.isNaN(parsedValue)) {
				const currentX = dragX ?? percent[0];
				const value = serialize(currentX, parsedValue);
				if (value !== propStatus.codeValue) {
					markEdit();
					setDragY(parsedValue);
					finishEdit(onSave(value), () => {
						setDragY(null);
					});
				}
			}
		},
		[
			dragX,
			onSave,
			percent,
			propStatus.codeValue,
			serialize,
			markEdit,
			finishEdit,
		],
	);

	const onZChange = useCallback(
		(newVal: number) => {
			markEdit();
			if (percent === null) {
				return;
			}

			setDragZ(newVal);
			onDragValueChange(
				serialize(dragX ?? percent[0], dragY ?? percent[1], serializeZ(newVal)),
			);
		},
		[dragX, dragY, onDragValueChange, percent, serialize, serializeZ, markEdit],
	);

	const onZChangeEnd = useCallback(
		(newVal: number) => {
			markEdit();
			if (percent === null) {
				return;
			}

			const currentX = dragX ?? percent[0];
			const currentY = dragY ?? percent[1];
			if (
				savedPercent === null ||
				currentX !== savedPercent[0] ||
				currentY !== savedPercent[1] ||
				newVal !== savedZValue
			) {
				finishEdit(
					onSave(serialize(currentX, currentY, serializeZ(newVal))),
					() => {
						setDragZ(null);
						onDragEnd('commit');
					},
				);
			} else {
				setDragZ(null);
				onDragEnd('cancel');
			}
		},
		[
			dragX,
			dragY,
			onDragEnd,
			onSave,
			percent,
			savedPercent,
			savedZValue,
			serialize,
			serializeZ,
			markEdit,
			finishEdit,
		],
	);

	const onZTextChange = useCallback(
		(newVal: string) => {
			if (percent === null) {
				return;
			}

			const parsedValue = Number(newVal);
			if (!Number.isNaN(parsedValue)) {
				const value = serialize(
					dragX ?? percent[0],
					dragY ?? percent[1],
					serializeZ(parsedValue),
				);
				if (value !== propStatus.codeValue) {
					markEdit();
					setDragZ(parsedValue);
					finishEdit(onSave(value), () => setDragZ(null));
				}
			}
		},
		[
			dragX,
			dragY,
			onSave,
			percent,
			propStatus.codeValue,
			serialize,
			serializeZ,
			markEdit,
			finishEdit,
		],
	);

	if (percent === null) {
		return (
			<UnsupportedStatus label="unsupported origin" formattedValue={false} />
		);
	}

	return (
		<span style={axisRowStyle}>
			<InputDragger
				onValueChangeCancel={onValueChangeCancel}
				type="number"
				value={dragX ?? percent[0]}
				buttonStyle={firstAxisStyle}
				style={firstAxisStyle}
				status="ok"
				small
				onValueChange={onXChange}
				onValueChangeEnd={onXChangeEnd}
				onTextChange={onXTextChange}
				min={-Infinity}
				max={Infinity}
				step={step}
				formatter={formatter}
				rightAlign={false}
				snapToStep={false}
				dragDecimalPlaces={decimalPlaces}
				aria-label="Transform origin X"
			/>
			<span style={axisGapStyle} />
			<InputDragger
				onValueChangeCancel={onValueChangeCancel}
				type="number"
				value={dragY ?? percent[1]}
				buttonStyle={nextAxisStyle}
				style={nextAxisStyle}
				status="ok"
				small
				onValueChange={onYChange}
				onValueChangeEnd={onYChangeEnd}
				onTextChange={onYTextChange}
				min={-Infinity}
				max={Infinity}
				step={step}
				formatter={formatter}
				rightAlign={false}
				snapToStep={false}
				dragDecimalPlaces={decimalPlaces}
				aria-label="Transform origin Y"
			/>
			{show3D ? (
				<>
					<span style={axisGapStyle} />
					<InputDragger
						onValueChangeCancel={onValueChangeCancel}
						type="number"
						value={dragZ ?? parsedZ?.value ?? 0}
						buttonStyle={nextAxisStyle}
						style={nextAxisStyle}
						status="ok"
						small
						onValueChange={onZChange}
						onValueChangeEnd={onZChangeEnd}
						onTextChange={onZTextChange}
						min={-Infinity}
						max={Infinity}
						step={step}
						formatter={(value) => `${value}${parsedZ?.unit ?? 'px'}`}
						rightAlign={false}
						snapToStep={false}
						dragDecimalPlaces={decimalPlaces}
						aria-label="Transform origin Z"
					/>
				</>
			) : null}
		</span>
	);
};
