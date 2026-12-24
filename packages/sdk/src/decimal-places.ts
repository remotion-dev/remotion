export const getDecimalPlaces = (num: number): number => {
	const [coefficient, exponent] = String(num).toLowerCase().split('e');
	const decimalIndex = coefficient.indexOf('.');
	const coefficientDecimals =
		decimalIndex === -1 ? 0 : coefficient.length - decimalIndex - 1;

	if (exponent === undefined) {
		return coefficientDecimals;
	}

	return Math.max(0, coefficientDecimals - Number(exponent));
};

export const getTimelineDisplayDecimalPlaces = ({
	defaultDecimalPlaces,
	step,
}: {
	readonly defaultDecimalPlaces: number;
	readonly step: number | undefined;
}): number => {
	return Math.max(
		defaultDecimalPlaces,
		step === undefined ? 0 : getDecimalPlaces(step),
	);
};
