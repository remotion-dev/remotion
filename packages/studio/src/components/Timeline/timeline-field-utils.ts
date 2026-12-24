import {EditorInternals} from '@remotion/sdk';

export const {
	getDecimalPlaces,
	getTimelineDisplayDecimalPlaces,
}: typeof EditorInternals = EditorInternals;

export const roundToDecimalPlaces = (
	value: number,
	decimalPlaces: number,
): number => {
	const factor = 10 ** decimalPlaces;
	const rounded = Math.round(value * factor) / factor;
	return Object.is(rounded, -0) ? 0 : rounded;
};

export const formatTimelineNumber = ({
	decimalPlaces,
	fixed,
	value,
}: {
	readonly decimalPlaces: number;
	readonly fixed: boolean;
	readonly value: number | string;
}): string => {
	const rounded = roundToDecimalPlaces(Number(value), decimalPlaces);
	return fixed && decimalPlaces > 0
		? rounded.toFixed(decimalPlaces)
		: String(rounded);
};

export const normalizeTimelineNumber = (value: number): number => {
	return roundToDecimalPlaces(value, 6);
};

export const draggerStyle: React.CSSProperties = {
	width: 80,
};

export const leftAlignedDraggerStyle: React.CSSProperties = {
	paddingLeft: 0,
};
