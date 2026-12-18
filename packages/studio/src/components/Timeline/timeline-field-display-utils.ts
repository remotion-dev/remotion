import {parseEditorScale, parseEditorTranslateWithUnits} from '@remotion/sdk';
import type {InteractivitySchemaField} from 'remotion';
import {
	formatTimelineNumber,
	getDecimalPlaces,
	getTimelineDisplayDecimalPlaces,
	normalizeTimelineNumber,
	roundToDecimalPlaces,
} from './timeline-field-utils';
import {
	parseCssRotationToDegrees,
	parseCssRotationToEuler,
} from './timeline-rotation-utils';
import {parseTransformOrigin} from './transform-origin-utils';

const DISPLAY_FALLBACK_DECIMAL_PLACES = 3;

const getFiniteNumericValue = (value: unknown): number | null => {
	if (typeof value !== 'number' && typeof value !== 'string') {
		return null;
	}

	const numericValue = Number(value);
	return Number.isFinite(numericValue) ? numericValue : null;
};

const formatUnknownNumberForDisplay = (value: number): string => {
	if (!Number.isFinite(value)) {
		return String(value);
	}

	return formatTimelineNumber({
		decimalPlaces: DISPLAY_FALLBACK_DECIMAL_PLACES,
		fixed: false,
		value: normalizeTimelineNumber(value),
	});
};

const normalizeUnknownForDisplay = (value: unknown): unknown => {
	if (typeof value === 'number' && Number.isFinite(value)) {
		return roundToDecimalPlaces(
			normalizeTimelineNumber(value),
			DISPLAY_FALLBACK_DECIMAL_PLACES,
		);
	}

	if (Array.isArray(value)) {
		return value.map(normalizeUnknownForDisplay);
	}

	if (value && typeof value === 'object') {
		return Object.fromEntries(
			Object.entries(value).map(([key, item]) => [
				key,
				normalizeUnknownForDisplay(item),
			]),
		);
	}

	return value;
};

const formatUnknownTimelineValueForDisplay = (value: unknown): string => {
	if (typeof value === 'number') {
		return formatUnknownNumberForDisplay(value);
	}

	if (
		value === null ||
		typeof value === 'string' ||
		typeof value === 'boolean' ||
		typeof value === 'bigint'
	) {
		return String(value);
	}

	if (value === undefined) {
		return 'undefined';
	}

	try {
		return JSON.stringify(normalizeUnknownForDisplay(value)) ?? String(value);
	} catch {
		return String(value);
	}
};

const formatNumberTimelineFieldValueForDisplay = ({
	fieldSchema,
	value,
}: {
	readonly fieldSchema: Extract<InteractivitySchemaField, {type: 'number'}>;
	readonly value: unknown;
}): string | null => {
	const numericValue = getFiniteNumericValue(value);
	if (numericValue === null) {
		return null;
	}

	const stepDecimals =
		fieldSchema.step === undefined ? null : getDecimalPlaces(fieldSchema.step);

	if (stepDecimals === null) {
		const digits = getDecimalPlaces(numericValue);
		return digits === 0 ? String(numericValue) : numericValue.toFixed(digits);
	}

	// The step controls increments, not the precision of source or typed values.
	// Keep finer values while trimming floating point noise.
	const normalizedValue =
		getDecimalPlaces(numericValue) > stepDecimals
			? Number(numericValue.toPrecision(15))
			: numericValue;
	return getDecimalPlaces(normalizedValue) > stepDecimals
		? String(normalizedValue)
		: normalizedValue.toFixed(stepDecimals);
};

type DisplayMode = 'text' | '2d' | '3d';

export type TimelineDisplayValue =
	| string
	| {
			readonly type:
				| 'translate'
				| 'transform-origin'
				| 'scale'
				| 'uv-coordinate'
				| 'rotation-css';
			readonly values: readonly string[];
	  };

const formatRotationTimelineFieldValueForDisplay = ({
	mode,
	fieldSchema,
	value,
}: {
	readonly mode: DisplayMode;
	readonly fieldSchema: Extract<
		InteractivitySchemaField,
		{type: 'rotation-css'} | {type: 'rotation-degrees'}
	>;
	readonly value: unknown;
}): TimelineDisplayValue | null => {
	const decimalPlaces = getTimelineDisplayDecimalPlaces({
		defaultDecimalPlaces: 1,
		step: fieldSchema.step,
	});
	const formatAngle = (angle: number) =>
		`${formatTimelineNumber({decimalPlaces, fixed: false, value: angle})}°`;
	if (fieldSchema.type === 'rotation-css' && mode !== 'text') {
		const angles = parseCssRotationToEuler(String(value ?? '0deg'));
		return mode === '3d' || angles[0] !== 0 || angles[1] !== 0
			? {type: fieldSchema.type, values: angles.map(formatAngle)}
			: formatAngle(angles[2]);
	}

	const degrees =
		fieldSchema.type === 'rotation-css'
			? parseCssRotationToDegrees(String(value ?? '0deg'))
			: getFiniteNumericValue(value);
	return degrees === null || !Number.isFinite(degrees)
		? null
		: formatAngle(degrees);
};

const formatScaleTimelineFieldValueForDisplay = ({
	fieldSchema,
	value,
	mode,
}: {
	readonly fieldSchema: Extract<InteractivitySchemaField, {type: 'scale'}>;
	readonly value: unknown;
	readonly mode: DisplayMode;
}): TimelineDisplayValue => {
	const decimalPlaces = getTimelineDisplayDecimalPlaces({
		defaultDecimalPlaces: 3,
		step: fieldSchema.step,
	});
	const formatScalePart = (part: number) =>
		formatTimelineNumber({decimalPlaces, fixed: true, value: part});
	const [x, y, z] = parseEditorScale(value);
	if (mode === 'text' && x === y && z === 1) {
		return formatScalePart(x);
	}

	const axes = mode === '3d' || z !== 1 ? [x, y, z] : [x, y];
	return {type: fieldSchema.type, values: axes.map(formatScalePart)};
};

const formatPositionTimelineFieldValueForDisplay = ({
	fieldSchema,
	value,
	mode,
}: {
	readonly fieldSchema: Extract<
		InteractivitySchemaField,
		{type: 'translate'} | {type: 'transform-origin'}
	>;
	readonly value: unknown;
	readonly mode: DisplayMode;
}): TimelineDisplayValue | null => {
	const {type} = fieldSchema;
	const decimalPlaces = getTimelineDisplayDecimalPlaces({
		defaultDecimalPlaces: type === 'translate' ? 1 : 2,
		step: fieldSchema.step,
	});
	const formatAxis = ({value: n, unit}: {value: number; unit: 'px' | '%'}) =>
		`${formatTimelineNumber({decimalPlaces, fixed: false, value: n})}${unit}`;
	const numericValue = getFiniteNumericValue(value);
	if (
		numericValue !== null &&
		(mode === 'text' || numericValue !== 0 || type === 'transform-origin')
	) {
		return formatAxis({
			value: numericValue,
			unit: type === 'translate' ? 'px' : '%',
		});
	}

	if (type === 'translate') {
		const translate = parseEditorTranslateWithUnits(String(value ?? '0px 0px'));
		if (translate === null) return null;
		const [x, y, z] = translate;
		const showZ =
			mode === '3d' || (z !== null && (mode === 'text' || z.value !== 0));
		const xy = [formatAxis(x), formatAxis(y)];
		return {
			type,
			values: showZ ? [...xy, z === null ? '0px' : formatAxis(z)] : xy,
		};
	}

	const parsed = parseTransformOrigin(value);
	if (parsed === null) return null;
	const showDepth =
		mode === '3d' ||
		(parsed.z !== null && (mode === 'text' || parseFloat(parsed.z) !== 0));
	const axes = [formatAxis(parsed.x), formatAxis(parsed.y)];
	return {type, values: showDepth ? [...axes, parsed.z ?? '0px'] : axes};
};

const formatUvCoordinatePartForDisplay = (
	value: number,
	decimalPlaces: number,
) =>
	formatTimelineNumber({
		decimalPlaces,
		fixed: true,
		value,
	});

const formatUvCoordinateTimelineFieldValueForDisplay = ({
	fieldSchema,
	value,
}: {
	readonly fieldSchema: Extract<
		InteractivitySchemaField,
		{type: 'uv-coordinate'}
	>;
	readonly value: unknown;
}): TimelineDisplayValue | null => {
	const decimalPlaces = getTimelineDisplayDecimalPlaces({
		defaultDecimalPlaces: 2,
		step: fieldSchema.step,
	});
	const numericValue = getFiniteNumericValue(value);

	if (numericValue !== null) {
		return formatUvCoordinatePartForDisplay(numericValue, decimalPlaces);
	}

	if (
		!Array.isArray(value) ||
		value.length !== 2 ||
		!value.every((item) => typeof item === 'number' && Number.isFinite(item))
	) {
		return null;
	}

	return {
		type: fieldSchema.type,
		values: value.map((axis) =>
			formatUvCoordinatePartForDisplay(axis, decimalPlaces),
		),
	};
};

export const getTimelineFieldDisplayValue = ({
	mode,
	fieldSchema,
	value,
}: {
	readonly mode: DisplayMode;
	readonly fieldSchema: InteractivitySchemaField | undefined;
	readonly value: unknown;
}): TimelineDisplayValue => {
	if (!fieldSchema) {
		return formatUnknownTimelineValueForDisplay(value);
	}

	if (value === undefined) {
		return 'unset';
	}

	switch (fieldSchema.type) {
		case 'number':
			return (
				formatNumberTimelineFieldValueForDisplay({fieldSchema, value}) ??
				formatUnknownTimelineValueForDisplay(value)
			);

		case 'rotation-css':
		case 'rotation-degrees':
			return (
				formatRotationTimelineFieldValueForDisplay({
					fieldSchema,
					value,
					mode,
				}) ?? formatUnknownTimelineValueForDisplay(value)
			);

		case 'scale':
			return formatScaleTimelineFieldValueForDisplay({
				fieldSchema,
				value,
				mode,
			});

		case 'translate':
		case 'transform-origin':
			return (
				formatPositionTimelineFieldValueForDisplay({
					fieldSchema,
					value,
					mode,
				}) ?? formatUnknownTimelineValueForDisplay(value)
			);

		case 'uv-coordinate':
			return (
				formatUvCoordinateTimelineFieldValueForDisplay({fieldSchema, value}) ??
				formatUnknownTimelineValueForDisplay(value)
			);

		case 'string':
		case 'text-content':
		case 'svg-path':
			return String(value);

		case 'asset':
		case 'array':
		case 'boolean':
		case 'transition-easing':
		case 'remotion-captions':
		case 'color':
		case 'enum':
		case 'font-family':
		case 'font-weight':
		case 'hidden':
			return formatUnknownTimelineValueForDisplay(value);

		default:
			throw new Error(`Unsupported field type: ${fieldSchema satisfies never}`);
	}
};

export const getTimelineDisplayText = (label: TimelineDisplayValue): string =>
	typeof label === 'string'
		? label
		: label.values.join(label.type === 'uv-coordinate' ? ', ' : ' ');

export const formatTimelineFieldValueForDisplay = (options: {
	readonly fieldSchema: InteractivitySchemaField | undefined;
	readonly value: unknown;
}): string =>
	getTimelineDisplayText(
		getTimelineFieldDisplayValue({...options, mode: 'text'}),
	);
