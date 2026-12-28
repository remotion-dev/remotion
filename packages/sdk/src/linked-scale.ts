import {normalizeNumber} from './translate-value';

export const clamp = (value: number, min: number, max: number): number => {
	return Math.min(max, Math.max(min, value));
};

export const getLinkedScale = ({
	axis,
	newValue,
	baseX,
	baseY,
	min,
	max,
}: {
	readonly axis: 'x' | 'y';
	readonly newValue: number;
	readonly baseX: number;
	readonly baseY: number;
	readonly min: number;
	readonly max: number;
}): [number, number] => {
	const drivingBase = axis === 'x' ? baseX : baseY;
	const linkedBase = axis === 'x' ? baseY : baseX;

	if (drivingBase === 0 || linkedBase === 0) {
		const clamped = normalizeNumber(clamp(newValue, min, max));
		return [clamped, clamped];
	}

	const clampedNewValue = clamp(newValue, min, max);
	let factor = clampedNewValue / drivingBase;
	let driving = clampedNewValue;
	let linked = linkedBase * factor;
	const clampedLinked = clamp(linked, min, max);

	if (clampedLinked !== linked) {
		factor = clampedLinked / linkedBase;
		linked = clampedLinked;
		driving = drivingBase * factor;
	}

	const clampedDriving = clamp(driving, min, max);
	const normalizedDriving = normalizeNumber(clampedDriving);
	const normalizedLinked = normalizeNumber(linked);

	return axis === 'x'
		? [normalizedDriving, normalizedLinked]
		: [normalizedLinked, normalizedDriving];
};
