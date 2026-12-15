const TRANSLATE_PATTERN =
	/^(-?\d+(?:\.\d+)?)(px|%)?(?:\s+(-?\d+(?:\.\d+)?)(px|%)?)?(?:\s+(-?\d+(?:\.\d+)?)(px)?)?$/i;
const translateDecimalPlaces = 1;

export const roundToDecimalPlaces = (
	value: number,
	decimalPlaces: number,
): number => {
	const factor = 10 ** decimalPlaces;
	const rounded = Math.round(value * factor) / factor;
	return Object.is(rounded, -0) ? 0 : rounded;
};

// Drops floating point noise such as 10.020000000000001.
export const normalizeNumber = (value: number): number =>
	roundToDecimalPlaces(value, 6);

export type ParsedTranslate = readonly [number, number, number | null];

export type TranslateUnit = 'px' | '%';

export type ParsedTranslateWithUnits = readonly [
	{readonly value: number; readonly unit: TranslateUnit},
	{readonly value: number; readonly unit: TranslateUnit},
	{readonly value: number; readonly unit: 'px'} | null,
];

export const parseEditorTranslateWithUnits = (
	value: string,
): ParsedTranslateWithUnits | null => {
	const match = value.match(TRANSLATE_PATTERN);
	if (!match) {
		return null;
	}

	const x = normalizeNumber(Number(match[1]));
	const y = match[3] === undefined ? 0 : normalizeNumber(Number(match[3]));
	const z = match[5] === undefined ? null : normalizeNumber(Number(match[5]));

	if (
		(match[2] === undefined && x !== 0) ||
		(match[3] !== undefined && match[4] === undefined && y !== 0) ||
		(match[5] !== undefined && match[6] === undefined && z !== 0)
	) {
		return null;
	}

	return [
		{
			value: x,
			unit:
				match[2] === undefined
					? 'px'
					: (match[2].toLowerCase() as TranslateUnit),
		},
		{
			value: y,
			unit:
				match[4] === undefined
					? 'px'
					: (match[4].toLowerCase() as TranslateUnit),
		},
		z === null
			? z
			: {
					value: z,
					unit: 'px',
				},
	];
};

/** Pixel translate coordinates; percentages and unparseable values read as the origin. */
export const parseEditorTranslate = (value: string): ParsedTranslate => {
	const parsed = parseEditorTranslateWithUnits(value);
	if (parsed === null || parsed[0].unit !== 'px' || parsed[1].unit !== 'px') {
		return [0, 0, null];
	}

	return [parsed[0].value, parsed[1].value, parsed[2]?.value ?? null];
};

const formatTranslateCoordinate = (
	value: number,
	decimalPlaces: number,
): string => {
	const rounded = roundToDecimalPlaces(normalizeNumber(value), decimalPlaces);
	return String(Object.is(rounded, -0) ? 0 : rounded);
};

export type SerializeEditorTranslateWithUnitsOptions = {
	readonly translate: ParsedTranslateWithUnits;
	readonly decimalPlaces?: number;
};

export const serializeEditorTranslateWithUnits = ({
	translate: [x, y, z],
	decimalPlaces = translateDecimalPlaces,
}: SerializeEditorTranslateWithUnitsOptions): string => {
	const xy = `${formatTranslateCoordinate(x.value, decimalPlaces)}${x.unit} ${formatTranslateCoordinate(y.value, decimalPlaces)}${y.unit}`;
	return z === null
		? xy
		: `${xy} ${formatTranslateCoordinate(z.value, decimalPlaces)}${z.unit}`;
};

export type SerializeEditorTranslateOptions = {
	readonly translate: ParsedTranslate;
	readonly decimalPlaces?: number;
};

export const serializeEditorTranslate = ({
	translate: [x, y, z],
	decimalPlaces = translateDecimalPlaces,
}: SerializeEditorTranslateOptions): string => {
	return serializeEditorTranslateWithUnits({
		translate: [
			{value: x, unit: 'px'},
			{value: y, unit: 'px'},
			z === null ? null : {value: z, unit: 'px'},
		],
		decimalPlaces,
	});
};
