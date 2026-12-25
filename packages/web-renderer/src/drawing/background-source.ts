import {splitAtTopLevel} from './background-image-rect';
import {parseUrlFunction} from './mask-image';

type Source = {url: string; density: number};

const parseDensity = (value: string) => {
	const match = /^([0-9]*\.?[0-9]+(?:e[+-]?\d+)?)(x|dppx|dpi|dpcm)$/i.exec(
		value,
	);
	if (!match) return null;
	const number = Number(match[1]);
	if (!Number.isFinite(number) || number <= 0) return null;
	if (match[2] === 'dpi') return number / 96;
	if (match[2] === 'dpcm') return (number * 2.54) / 96;
	return number;
};

export const backgroundSource = (
	image: string,
	pixelRatio: number,
): Source | null => {
	const direct = parseUrlFunction(image);
	if (direct !== null) return {url: direct, density: 1};
	if (!image.startsWith('image-set(') || !image.endsWith(')')) return null;
	// Computed URL candidates only. Do not guess support for type() or
	// convert gradients to URLs. Only the selected asset enters the loader.
	let selected: Source | null = null;
	for (const candidate of splitAtTopLevel(image.slice(10, -1), ',')) {
		const [value, descriptor = '1x', extra] = splitAtTopLevel(candidate, ' ');
		const url = parseUrlFunction(value);
		const density = parseDensity(descriptor);
		if (extra !== undefined || url === null || density === null) return null;
		// Prefer the lowest sufficient density, or the largest available.
		if (
			!selected ||
			(selected.density < pixelRatio
				? density > selected.density
				: density >= pixelRatio && density < selected.density)
		)
			selected = {url, density};
	}

	return selected;
};
