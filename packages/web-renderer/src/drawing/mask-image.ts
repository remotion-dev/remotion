import {parseLengthPercentage, splitAtTopLevel} from './background-image-rect';
import {getLocalSvgFragmentId, getFragmentTarget} from './local-svg-fragment';

type GradientMaskImageInfo = {
	type: 'gradient';
	value: string;
};

export type UrlMaskImageInfo = {
	type: 'url';
	src: string;
	maskSize: string;
	maskRepeat: string;
	maskPosition: string;
	maskOrigin: string;
	usesCustomBox: boolean;
};

type SingleMaskImageInfo =
	| GradientMaskImageInfo
	| {type: 'luminance-url'; src: string}
	| UrlMaskImageInfo
	| {type: 'svg-mask'; resource: SVGMaskElement | null};
type MaskLayerStyle = Pick<
	CSSStyleDeclaration,
	| 'padding'
	| 'borderWidth'
	| 'borderRadius'
	| 'maskSize'
	| 'maskPosition'
	| 'maskRepeat'
	| 'maskOrigin'
	| 'maskClip'
	| 'maskMode'
>;
export type MaskImageInfo =
	| UrlMaskImageInfo
	| {
			type: 'layers';
			hasLuminanceGradientAndImage: boolean;
			layers: (SingleMaskImageInfo | null)[];
			style: MaskLayerStyle;
			composite: string;
	  };

export const getMaskImageValue = (
	computedStyle: CSSStyleDeclaration,
): string | null => {
	// Check both standard and webkit-prefixed properties
	const {maskImage, webkitMaskImage} = computedStyle;

	const value = maskImage || webkitMaskImage;

	if (!value || value === 'none') {
		return null;
	}

	return value;
};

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

const getMaskProperty = ({
	standard,
	prefixed,
	layer,
}: {
	standard: string;
	prefixed: string;
	layer: number;
}) => {
	const values = splitAtTopLevel(standard || prefixed, ',');
	return values[layer % values.length];
};

const normalizeCssValue = (value: string) =>
	value.trim().toLowerCase().replace(/\s+/g, ' ');

const getMaskMode = (computedStyle: CSSStyleDeclaration, layer: number) =>
	normalizeCssValue(
		getMaskProperty({standard: computedStyle.maskMode, prefixed: '', layer}),
	);

export const isSingleAxisRepeat = (repeat: string) =>
	['repeat-x', 'repeat-y', 'repeat no-repeat', 'no-repeat repeat'].includes(
		repeat,
	);

export const needsCssTiling = (repeat: string) =>
	/round|space/.test(repeat) || isSingleAxisRepeat(repeat);

export const isBoxClippedTiledMask = (
	info: Extract<MaskImageInfo, {type: 'layers'}>,
) => {
	if (
		!info.layers.some(
			(layer) => layer?.type === 'url' && needsCssTiling(layer.maskRepeat),
		)
	)
		return false;

	// SVG mask regions can reveal descendants beyond the border box, even
	// with mask-clip: border-box. Chromium clips the mixed HTML mask to
	// the box but paints the extra padding inside a foreignObject.
	const clips = splitAtTopLevel(info.style.maskClip, ',');
	return info.layers.every((layer, index) =>
		layer?.type === 'svg-mask'
			? /Chrome\/|Chromium\//.test(navigator.userAgent)
			: clips[index % clips.length] !== 'no-clip',
	);
};

const validateUrlMaskImageStyle = (
	computedStyle: CSSStyleDeclaration,
	layer: number,
) => {
	const maskSize = normalizeCssValue(
		getMaskProperty({
			standard: computedStyle.maskSize,
			prefixed: computedStyle.webkitMaskSize,
			layer,
		}),
	);
	const maskPosition = normalizeCssValue(
		getMaskProperty({
			standard: computedStyle.maskPosition,
			prefixed: computedStyle.webkitMaskPosition,
			layer,
		}),
	);
	const maskRepeat = normalizeCssValue(
		getMaskProperty({
			standard: computedStyle.maskRepeat,
			prefixed: computedStyle.webkitMaskRepeat,
			layer,
		}),
	);
	const maskMode = getMaskMode(computedStyle, layer);
	const maskOrigin = normalizeCssValue(
		getMaskProperty({
			standard: computedStyle.maskOrigin,
			prefixed: computedStyle.webkitMaskOrigin,
			layer,
		}),
	);
	const maskClip = normalizeCssValue(
		getMaskProperty({
			standard: computedStyle.maskClip,
			prefixed: computedStyle.webkitMaskClip,
			layer,
		}),
	);

	const positionParts = splitAtTopLevel(maskPosition, ' ');
	const isSupportedPosition =
		positionParts.length === 2 &&
		positionParts.every(
			(value) =>
				['left', 'right', 'top', 'bottom', 'center'].includes(value) ||
				parseLengthPercentage(value) !== null ||
				/^(calc|min|max|clamp)\(/.test(value),
		);
	const sizeParts = splitAtTopLevel(maskSize, ' ');
	const isSupportedSize =
		['contain', 'cover'].includes(maskSize) ||
		(sizeParts.length <= 2 &&
			sizeParts.every(
				(value) =>
					value === 'auto' ||
					value.includes('(') ||
					(parseLengthPercentage(value)?.value ?? -1) >= 0,
			));
	const axes = maskRepeat.split(' ');
	const supportedRepeat =
		maskRepeat === 'repeat-x' ||
		maskRepeat === 'repeat-y' ||
		(axes.length <= 2 &&
			axes.every((axis) =>
				['repeat', 'no-repeat', 'space', 'round'].includes(axis),
			));
	const boxes = ['border-box', 'padding-box', 'content-box'];
	const unsupportedProperties = [
		!isSupportedSize ? `mask-size: ${maskSize}` : null,
		!isSupportedPosition ? `mask-position: ${maskPosition}` : null,
		!supportedRepeat ? `mask-repeat: ${maskRepeat}` : null,
		!['', 'alpha', 'match-source', 'luminance'].includes(maskMode)
			? `mask-mode: ${maskMode}`
			: null,
		!boxes.includes(maskOrigin) ? `mask-origin: ${maskOrigin}` : null,
		maskClip !== 'no-clip' && !boxes.includes(maskClip)
			? `mask-clip: ${maskClip}`
			: null,
	].filter((property): property is string => property !== null);

	if (unsupportedProperties.length > 0) {
		throw new Error(
			'@remotion/web-renderer only supports URL masks with pixel/percentage/CSS-math/auto/contain/cover sizing, repeat/no-repeat/round/space tiling, pixel/percentage/CSS-math mask positioning, and border-box, padding-box or content-box as origin and clip, plus no-clip for mask-clip. ' +
				`Unsupported value${unsupportedProperties.length === 1 ? '' : 's'}: ${unsupportedProperties.join(', ')}`,
		);
	}

	// destination-in only reads alpha. Use CSS to convert luminance to alpha first.
	if (maskMode === 'luminance') return {type: 'luminance-url'} as const;
	return {
		type: 'url',
		maskSize,
		maskRepeat,
		maskPosition,
		maskOrigin,
		usesCustomBox: maskOrigin !== 'border-box' || maskClip !== 'border-box',
	} as const;
};

const parseSingleMaskImage = (
	maskImageValue: string,
	computedStyle: CSSStyleDeclaration,
	layer: number,
	element: Element,
): SingleMaskImageInfo => {
	const url = parseUrlFunction(maskImageValue);
	if (url !== null) {
		if (!url) {
			throw new Error('mask-image: url() must contain a URL');
		}

		const id = getLocalSvgFragmentId(url, element);
		if (id !== null) {
			const resource = getFragmentTarget(element, id);
			return {
				type: 'svg-mask',
				resource: resource instanceof SVGMaskElement ? resource : null,
			};
		}

		return {
			src: new URL(url, document.baseURI).href,
			...validateUrlMaskImageStyle(computedStyle, layer),
		};
	}

	if (
		/^\s*(repeating-)?(linear|radial|conic)-gradient\(/i.test(maskImageValue)
	) {
		return {type: 'gradient', value: maskImageValue.trim()};
	}

	if (maskImageValue.trim().toLowerCase().startsWith('url(')) {
		throw new Error(
			'@remotion/web-renderer only supports a single mask-image: url() layer',
		);
	}

	throw new Error(`Unsupported mask-image layer: ${maskImageValue}`);
};

export const getMaskComposite = (style: CSSStyleDeclaration) => {
	if (CSS.supports('mask-composite', style.maskComposite))
		return style.maskComposite;
	// WebKit can leave empty entries in the standard list for legacy operators.
	const legacy = style.getPropertyValue('-webkit-mask-composite');
	if (CSS.supports('-webkit-mask-composite', legacy)) return legacy;
	throw new Error(
		`Unsupported mask-composite value: ${style.maskComposite}. Use add, subtract, intersect, or exclude.`,
	);
};

export const applyMaskComposite = (target: HTMLElement, composite: string) => {
	if (CSS.supports('mask-composite', composite)) {
		target.style.maskComposite = composite;
	} else {
		// Chromium serializes WebkitMaskComposite as an invalid unprefixed
		// declaration. Keep the prefix in the SVG by writing this attribute last.
		target.setAttribute(
			'style',
			target.style.cssText + '; -webkit-mask-composite: ' + composite + ';',
		);
	}
};

export const parseMaskImage = (
	value: string,
	computedStyle: CSSStyleDeclaration,
	element: Element,
): MaskImageInfo | null => {
	const images = splitAtTopLevel(value, ',');
	const layers = images.map((image, index) =>
		image === 'none'
			? null
			: parseSingleMaskImage(image, computedStyle, index, element),
	);
	// CanvasPattern softens the clipped edge of single-axis repeats.
	// Let CSS size round tiles and distribute space between tiles, including
	// the mask-position fallback when fewer than two tiles fit.
	if (
		layers.length === 1 &&
		layers[0]?.type === 'url' &&
		!layers[0].usesCustomBox &&
		!needsCssTiling(layers[0].maskRepeat)
	)
		return layers[0];
	// Gradients and multiple layers are drawn by the browser's own CSS masking.
	return {
		type: 'layers',
		// Resolve the repeated mode list at the original index, including none layers.
		hasLuminanceGradientAndImage:
			layers.some((layer) => layer?.type === 'luminance-url') &&
			layers.some(
				(layer, index) =>
					layer?.type === 'gradient' &&
					getMaskMode(computedStyle, index) === 'luminance',
			),
		composite: getMaskComposite(computedStyle),
		style: {
			padding: computedStyle.padding,
			borderWidth: computedStyle.borderWidth,
			// The content has its outer radius already. Only the inner clip
			// needs the radius to compute the inset curves.
			borderRadius: /(content|padding)-box/.test(computedStyle.maskClip)
				? computedStyle.borderRadius
				: '0px',
			maskSize: computedStyle.maskSize,
			maskPosition: computedStyle.maskPosition,
			maskRepeat: computedStyle.maskRepeat,
			maskOrigin: computedStyle.maskOrigin,
			maskClip: computedStyle.maskClip,
			maskMode: computedStyle.maskMode,
		},
		layers,
	};
};

const cssUrlPattern =
	/url\((?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?:\\.|[^)\\])*)\)/gi;

const svgResourceUrlProperties = [
	'mask',
	'mask-image',
	'-webkit-mask-image',
	'fill',
	'stroke',
	'filter',
	'clip-path',
	'marker-start',
	'marker-mid',
	'marker-end',
] as const;

const hasExternalSvgResourceReference = (
	resource: Element,
	visited: Set<Element>,
): boolean => {
	if (visited.has(resource)) {
		return false;
	}

	visited.add(resource);

	for (const node of [resource, ...resource.querySelectorAll('*')]) {
		if (
			!(node instanceof SVGElement) ||
			node instanceof SVGForeignObjectElement
		) {
			return true;
		}

		if (
			node instanceof SVGStyleElement &&
			node.textContent &&
			/@import/i.test(node.textContent)
		) {
			return true;
		}

		if (!(node instanceof SVGAElement)) {
			const href =
				node.getAttribute('href') ??
				node.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
			if (href && href.trim()) {
				const id = getLocalSvgFragmentId(href, node);
				if (id === null) {
					return true;
				}

				const target = getFragmentTarget(node, id);
				if (target && hasExternalSvgResourceReference(target, visited)) {
					return true;
				}
			}
		}

		const style = getComputedStyle(node);
		for (const property of svgResourceUrlProperties) {
			const value = style.getPropertyValue(property);
			if (!value || !value.toLowerCase().includes('url(')) {
				continue;
			}

			for (const match of value.matchAll(cssUrlPattern)) {
				const url = parseUrlFunction(match[0]);
				if (!url) {
					return true;
				}

				const id = getLocalSvgFragmentId(url, node);
				if (id === null) {
					return true;
				}

				const target = getFragmentTarget(node, id);
				if (target && hasExternalSvgResourceReference(target, visited)) {
					return true;
				}
			}
		}
	}

	return false;
};

export const hasUrlMaskImage = (
	style: CSSStyleDeclaration,
	element: Element,
) => {
	const value = getMaskImageValue(style);
	if (!value) {
		return false;
	}

	const visited = new Set<Element>();
	return splitAtTopLevel(value, ',').some((layer) => {
		if (!layer.toLowerCase().startsWith('url(')) {
			return false;
		}

		const url = parseUrlFunction(layer);
		if (!url) {
			return true;
		}

		const id = getLocalSvgFragmentId(url, element);
		if (id === null) {
			return true;
		}

		const target = getFragmentTarget(element, id);
		return (
			target instanceof SVGMaskElement &&
			hasExternalSvgResourceReference(target, visited)
		);
	});
};
