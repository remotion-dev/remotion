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

// A picture source and a CSS image-set can disagree (notably for SVG).
// Ask the CSS engine with a solid tile, without fetching any candidate URL.
const typeSupport = new Map<string, Promise<boolean>>();
const probeType = async (type: string) => {
	const tile = document.createElement('div');
	tile.style.cssText = 'width:1px;height:1px';
	tile.style.backgroundImage = `image-set(linear-gradient(black, black) type("${CSS.escape(type)}"))`;
	const content = new XMLSerializer().serializeToString(tile);
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><foreignObject width="1" height="1">${content}</foreignObject></svg>`;
	const image = new Image();
	image.src = 'data:image/svg+xml,' + encodeURIComponent(svg);
	await image.decode();
	const ctx = new OffscreenCanvas(1, 1).getContext('2d')!;
	ctx.drawImage(image, 0, 0);
	return ctx.getImageData(0, 0, 1, 1).data[3] !== 0;
};

const supportsType = (type: string) => {
	const cached = typeSupport.get(type);
	if (cached) return cached;
	const result = probeType(type).catch(() => {
		// A blocked probe must not permanently disable this type.
		typeSupport.delete(type);
		return false;
	});
	if (typeSupport.size < 64) typeSupport.set(type, result);
	return result;
};

type Candidate = {source: Source; type: string | null};
const selectSource = (
	candidates: Candidate[],
	pixelRatio: number,
	unsupported: Set<string> | null,
) => {
	let selected: Source | null = null;
	for (const {source, type} of candidates) {
		if (type !== null && unsupported?.has(type)) continue;
		const {density} = source;
		// Prefer the lowest sufficient density, or the largest available.
		if (
			!selected ||
			(selected.density < pixelRatio
				? density > selected.density
				: density >= pixelRatio && density < selected.density)
		)
			selected = source;
	}

	return selected;
};

export const parseImageSource = (
	image: string,
	pixelRatio: number,
): Source | Promise<Source | null> | null => {
	const direct = parseUrlFunction(image);
	if (direct !== null) return {url: direct, density: 1};
	if (!image.startsWith('image-set(') || !image.endsWith(')')) return null;
	const candidates: Candidate[] = [];
	for (const candidate of splitAtTopLevel(image.slice(10, -1), ',')) {
		const [value, ...descriptors] = splitAtTopLevel(candidate, ' ');
		const url = parseUrlFunction(value);
		if (url === null) return null;
		let resolution: number | null = null;
		let type: string | null = null;
		for (const descriptor of descriptors) {
			const match = /^type\("([^"]*)"\)$/.exec(descriptor);
			if (match && type === null) {
				type = match[1];
				continue;
			}

			if (resolution !== null) return null;
			resolution = parseDensity(descriptor);
			if (resolution === null) return null;
		}

		candidates.push({source: {url, density: resolution ?? 1}, type});
	}

	if (candidates.every((candidate) => candidate.type === null))
		return selectSource(candidates, pixelRatio, null);
	const unsupported = new Set<string>();
	return Promise.all(
		candidates.map(async ({type}) => {
			if (type !== null && !(await supportsType(type))) unsupported.add(type);
		}),
	).then(() => selectSource(candidates, pixelRatio, unsupported));
};
