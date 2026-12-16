import type {BorderRadiusCorners} from './border-radius';

const cache = new WeakMap<Element, {key: string; image: HTMLImageElement}>();

// Chromium rasterizes a clipped canvas fill differently from a rounded
// CSS box. An SVG rect paints the curve and the color in a single pass.
export const drawRoundedFill = async ({
	ctx,
	element,
	style,
	rect,
	corners,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	element: Element;
	style: CSSStyleDeclaration;
	rect: DOMRect;
	corners: BorderRadiusCorners;
}) => {
	const {width, height, left, top} = rect;
	const {horizontal: rx, vertical: ry} = corners.topLeft;
	if (
		!(rx > 0 && ry > 0 && width > 0 && height > 0) ||
		!(
			element instanceof HTMLDivElement || element instanceof HTMLSpanElement
		) ||
		style.backgroundImage !== 'none' ||
		style.backgroundClip !== 'border-box' ||
		style.borderWidth !== '0px' ||
		style.boxShadow !== 'none' ||
		style.outlineStyle !== 'none' ||
		style.clipPath !== 'none' ||
		style.filter !== 'none' ||
		style.backdropFilter !== 'none' ||
		style.maskImage !== 'none' ||
		style.opacity !== '1' ||
		style.mixBlendMode !== 'normal' ||
		!['', 'round', 'superellipse(1)'].includes(
			style.getPropertyValue('corner-shape'),
		) ||
		!/^rgb\(\d+, \d+, \d+\)$/.test(style.backgroundColor) ||
		![width, height, left, top].every(Number.isInteger) ||
		!Object.values(corners).every(
			(c) => c.horizontal === rx && c.vertical === ry,
		) ||
		!/Chrome\/|Chromium\//.test(
			element.ownerDocument.defaultView?.navigator.userAgent ?? '',
		) ||
		ctx.globalAlpha !== 1
	)
		return false;

	// Whole-pixel translation preserves the coverage of the SVG rect.
	const matrix = ctx.getTransform();
	if (
		matrix.a !== 1 ||
		matrix.d !== 1 ||
		matrix.b !== 0 ||
		matrix.c !== 0 ||
		!Number.isInteger(matrix.e) ||
		!Number.isInteger(matrix.f)
	)
		return false;
	const key = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" rx="${rx}" ry="${ry}" fill="${style.backgroundColor}"/></svg>`;
	const previous = cache.get(element);
	let image = previous?.image;
	if (!image || previous?.key !== key) {
		image = new Image();
		image.src = 'data:image/svg+xml,' + encodeURIComponent(key);
		try {
			await image.decode();
		} catch {
			return false;
		}

		cache.set(element, {key, image});
	}

	ctx.drawImage(image, left, top);
	return true;
};
