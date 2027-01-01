import {splitAtTopLevel} from './background-image-rect';

export const parseUrlFunction = (value: string): string | null => {
	const trimmed = value.trim();
	if (!trimmed.toLowerCase().startsWith('url(')) {
		return null;
	}

	let index = 4;
	while (/\s/.test(trimmed[index] ?? '')) {
		index++;
	}

	const quote =
		trimmed[index] === '"' || trimmed[index] === "'" ? trimmed[index] : null;
	if (quote) {
		index++;
	}

	let url = '';
	let closedQuote = quote === null;
	for (; index < trimmed.length; index++) {
		const char = trimmed[index];
		if (char === '\\') {
			const next = trimmed[index + 1];
			if (next === undefined) {
				return null;
			}

			url += next;
			index++;
			continue;
		}

		if (quote && char === quote) {
			closedQuote = true;
			index++;
			break;
		}

		if (!quote && char === ')') {
			break;
		}

		url += char;
	}

	if (!closedQuote) {
		return null;
	}

	while (/\s/.test(trimmed[index] ?? '')) {
		index++;
	}

	if (trimmed[index] !== ')') {
		return null;
	}

	index++;
	while (/\s/.test(trimmed[index] ?? '')) {
		index++;
	}

	if (index !== trimmed.length) {
		return null;
	}

	return url.trim();
};

type Source = {url: string; density: number};

const parseDensity = (value: string) => {
	const match = /^([0-9]*\.?[0-9]+(?:e[+-]?\d+)?)(x|dppx|dpi|dpcm)$/i.exec(
		value,
	);
	if (!match) return null;
	const number = Number(match[1]);
	const unit = match[2].toLowerCase();
	if (!Number.isFinite(number) || number <= 0) return null;
	if (unit === 'dpi') return number / 96;
	if (unit === 'dpcm') return (number * 2.54) / 96;
	return number;
};

export const parseImageSource = (
	image: string,
	pixelRatio: number,
): Source | null => {
	const direct = parseUrlFunction(image);
	if (direct !== null) return {url: direct, density: 1};
	if (!image.startsWith('image-set(') || !image.endsWith(')')) return null;
	// A generated image can compete with a URL at another density.
	// Only the selected candidate needs to resolve to a URL.
	let selected: {value: string; density: number} | null = null;
	for (const candidate of splitAtTopLevel(image.slice(10, -1), ',')) {
		const [value, descriptor = '1x', extra] = splitAtTopLevel(candidate, ' ');
		if (!value) return null;
		const density = parseDensity(descriptor);
		if (extra !== undefined || density === null) return null;
		// Prefer the lowest sufficient density, or the largest available.
		if (
			!selected ||
			(selected.density < pixelRatio
				? density > selected.density
				: density >= pixelRatio && density < selected.density)
		)
			selected = {value, density};
	}

	if (!selected) return null;
	const url = parseUrlFunction(selected.value);
	return url === null ? null : {url, density: selected.density};
};

// Chromium serializes type() after the density. Keep type selection
// local to native capture so the DOM composer still rejects typed sets.
export const parseNativeImageSource = async (layer: string) => {
	if (layer.startsWith('image-set(') && layer.includes('type(')) {
		const candidates = splitAtTopLevel(layer.slice(10, -1), ',');
		const supported: string[] = [];
		for (const candidate of candidates) {
			const type = / type\("([^"]+)"\)$/.exec(candidate);
			if (!type) {
				supported.push(candidate);
			} else if (
				type[1].toLowerCase() === 'image/svg+xml' ||
				(typeof ImageDecoder !== 'undefined' &&
					(await ImageDecoder.isTypeSupported(type[1])))
			) {
				supported.push(candidate.slice(0, type.index));
			}
		}

		layer = `image-set(${supported.join(',')})`;
	}

	return parseImageSource(layer, window.devicePixelRatio);
};
