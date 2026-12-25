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

const takeMeasurement = ({
	text,
	fontFamily,
	fontSize,
	fontWeight,
	letterSpacing,
	fontVariantNumeric,
	additionalStyles,
	textTransform,
}: Omit<Word, 'fontFamily'> & {fontFamily: string | null}): {
	boundingBox: DOMRect;
	computedFontFamily: string;
} => {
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
		for (const key of Object.keys(
			additionalStyles,
		) as (keyof typeof additionalStyles)[]) {
			node.style[key] = additionalStyles[key];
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
	const computedFontFamily = window.getComputedStyle(node).fontFamily;
	const boundingBox = node.getBoundingClientRect();
	document.body.removeChild(node);

	return {
		boundingBox,
		computedFontFamily,
	};
};

// A font without glyphs for the text (e.g. a Latin subset for a Persian word)
// can have the same dimensions as the fallback font even if it is loaded.
// Measuring Latin letters tells the two cases apart, and `document.fonts.check()`
// catches a subset that does cover the text but is still loading.
const isLoadedWithoutGlyphsForText = (
	word: Omit<Word, 'fontFamily'>,
	computedFontFamily: string,
) => {
	const latin = {...word, text: 'abcdefghijklm'};
	const withFont = takeMeasurement({
		...latin,
		fontFamily: computedFontFamily,
	}).boundingBox;
	const withFallback = takeMeasurement({
		...latin,
		fontFamily: null,
	}).boundingBox;

	return (
		(withFont.width !== withFallback.width ||
			withFont.height !== withFallback.height) &&
		document.fonts.check(
			`${word.fontWeight ?? 'normal'} 16px ${computedFontFamily}`,
			word.text,
		)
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
	validateFontIsLoaded,
	additionalStyles,
	textTransform,
}: Word): Dimensions => {
	const key = `${text}-${fontFamily}-${fontWeight}-${fontSize}-${letterSpacing}-${fontVariantNumeric}-${textTransform}-${JSON.stringify(additionalStyles)}`;

	if (wordCache.has(key)) {
		return wordCache.get(key) as Dimensions;
	}

	const {boundingBox, computedFontFamily} = takeMeasurement({
		fontFamily,
		fontSize,
		text,
		fontVariantNumeric,
		fontWeight,
		letterSpacing,
		additionalStyles,
		textTransform,
	});

	if (validateFontIsLoaded && text.trim().length > 0) {
		const {
			boundingBox: boundingBoxOfFallbackFont,
			computedFontFamily: computedFallback,
		} = takeMeasurement({
			fontFamily: null,
			fontSize,
			text,
			fontVariantNumeric,
			fontWeight,
			letterSpacing,
			additionalStyles,
			textTransform,
		});

		const sameAsFallbackFont =
			boundingBox.height === boundingBoxOfFallbackFont.height &&
			boundingBox.width === boundingBoxOfFallbackFont.width;

		// Ensure there are at least 4 unique characters, with just a few, there is more likely to be a false positive
		if (
			sameAsFallbackFont &&
			computedFallback !== computedFontFamily &&
			new Set(text).size > 4 &&
			!isLoadedWithoutGlyphsForText(
				{
					text,
					fontSize,
					fontVariantNumeric,
					fontWeight,
					letterSpacing,
					additionalStyles,
					textTransform,
				},
				computedFontFamily,
			)
		) {
			const err = [
				`Called measureText() with "fontFamily": ${JSON.stringify(
					fontFamily,
				)} but it looks like the font is not loaded at the time of calling.`,
				`A measurement with the fallback font ${computedFallback} was taken and had the same dimensions, indicating that the browser used the fallback font.`,
				'See https://remotion.dev/docs/layout-utils/best-practices for best practices.',
			];
			throw new Error(err.join('\n'));
		}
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
