export type Dimensions = {
	width: number;
	height: number;
};

export type ModifyableCSSProperties<T = Partial<CSSStyleDeclaration>> = {
	[P in keyof T as P extends 'length'
		? never
		: P extends keyof CSSPropertiesOnWord
			? never
			: T[P] extends string | number
				? P
				: never]: T[P];
};

export type TextTransform =
	| '-moz-initial'
	| 'inherit'
	| 'initial'
	| 'revert'
	| 'revert-layer'
	| 'unset'
	| 'none'
	| 'capitalize'
	| 'full-size-kana'
	| 'full-width'
	| 'lowercase'
	| 'uppercase';

type CSSPropertiesOnWord = {
	fontFamily: string;
	fontSize: number | string;
	fontWeight?: number | string;
	letterSpacing?: string;
	fontVariantNumeric?: string;
	textTransform?: TextTransform;
};

export type Word = {
	text: string;
	validateFontIsLoaded?: boolean;
	additionalStyles?: ModifyableCSSProperties;
} & CSSPropertiesOnWord;

// Browsers keep this module alive for the whole session (e.g. in Remotion
// Studio), so the cache must not grow without bound for long editing sessions.
const WORD_CACHE_MAX_ENTRIES = 1000;
const wordCache = new Map<string, Dimensions>();

const normalizeFamily = (family: string) =>
	family
		.trim()
		.replace(/^(['"])(.*)\1$/, '$2')
		.replace(/\\(.)/g, '$1')
		.toLowerCase();

const isFontLoaded = (node: HTMLSpanElement, boundingBox: DOMRect): boolean => {
	const style = window.getComputedStyle(node);
	const {fontFamily} = style;

	// A quoted family name can itself contain commas.
	const firstFamily =
		fontFamily.match(/^"(?:\\.|[^"\\])*"|^[^,]+/)?.[0] ?? fontFamily;
	const name = normalizeFamily(firstFamily);
	let registered = false;

	// check() also returns true for a family that was never registered.
	for (const face of document.fonts) {
		if (normalizeFamily(face.family) !== name) {
			continue;
		}

		registered = true;
		if (face.status !== 'loaded') {
			continue;
		}

		const {fontStyle, fontWeight, fontSize, fontStretch} = style;
		const font = `${fontStyle} ${fontWeight} ${fontSize} ${firstFamily}`;
		const text = node.innerText;
		if (fontStretch === '100%') {
			return document.fonts.check(font, text);
		}

		// Let the browser convert the computed stretch percentage to a shorthand keyword.
		node.style.font = font;
		node.style.fontStretch = fontStretch;
		return document.fonts.check(node.style.font || font, text);
	}

	if (registered) {
		return false;
	}

	// System fonts are absent from document.fonts. A short sample can match by chance.
	if (new Set(node.innerText).size <= 4) {
		return true;
	}

	node.style.fontFamily = '';
	if (window.getComputedStyle(node).fontFamily === fontFamily) {
		return true;
	}

	const fallback = node.getBoundingClientRect();
	return (
		boundingBox.width !== fallback.width ||
		boundingBox.height !== fallback.height
	);
};

/*
 * @description Calculates the width and height of specified text to be used for layout calculations. Only works in the browser, not in Node.js or Bun.
 * @see [Documentation](https://remotion.dev/docs/layout-utils/measure-text)
 */
export const measureText = ({
	text,
	fontFamily,
	fontSize,
	fontWeight,
	letterSpacing,
	fontVariantNumeric,
	validateFontIsLoaded = false,
	additionalStyles,
	textTransform,
}: Word): Dimensions => {
	const key = `${validateFontIsLoaded}-${text}-${fontFamily}-${fontWeight}-${fontSize}-${letterSpacing}-${fontVariantNumeric}-${textTransform}-${JSON.stringify(additionalStyles)}`;

	if (wordCache.has(key)) {
		return wordCache.get(key) as Dimensions;
	}

	if (typeof document === 'undefined') {
		throw new Error('measureText() can only be called in a browser.');
	}

	const node = document.createElement('span');

	if (fontFamily) {
		node.style.fontFamily = fontFamily;
	}

	node.style.display = 'inline-block';
	node.style.position = 'absolute';
	node.style.top = `-10000px`;
	node.style.whiteSpace = 'pre';
	node.style.fontSize =
		typeof fontSize === 'string' ? fontSize : `${fontSize}px`;

	if (additionalStyles) {
		for (const property of Object.keys(
			additionalStyles,
		) as (keyof typeof additionalStyles)[]) {
			node.style[property] = additionalStyles[property];
		}
	}

	if (fontWeight) {
		node.style.fontWeight = fontWeight.toString();
	}

	if (letterSpacing) {
		node.style.letterSpacing = letterSpacing;
	}

	if (fontVariantNumeric) {
		node.style.fontVariantNumeric = fontVariantNumeric;
	}

	if (textTransform) {
		node.style.textTransform = textTransform;
	}

	node.innerText = text;

	document.body.appendChild(node);
	let boundingBox: DOMRect;
	try {
		boundingBox = node.getBoundingClientRect();
		if (
			validateFontIsLoaded &&
			text.trim().length > 0 &&
			!isFontLoaded(node, boundingBox)
		) {
			const err = [
				`Called measureText() with "fontFamily": ${JSON.stringify(
					fontFamily,
				)} but it looks like the font is not loaded at the time of calling.`,
				'See https://remotion.dev/docs/layout-utils/best-practices for best practices.',
			];
			throw new Error(err.join('\n'));
		}
	} finally {
		node.remove();
	}

	const result = {height: boundingBox.height, width: boundingBox.width};
	if (wordCache.size >= WORD_CACHE_MAX_ENTRIES) {
		const oldest = wordCache.keys().next().value;
		if (oldest !== undefined) {
			wordCache.delete(oldest);
		}
	}

	wordCache.set(key, result);

	return result;
};
