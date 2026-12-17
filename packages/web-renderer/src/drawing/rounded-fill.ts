import type {BorderRadiusCorners} from './border-radius';
import {getGradientImage, needsGradientImage} from './repeating-gradient';

const cache = new WeakMap<Element, {key: string; image: HTMLImageElement}>();

// Chromium rasterizes a clipped canvas fill differently from a rounded
// CSS box. An SVG image paints the curve and the color in a single pass.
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
		!(width > 0 && height > 0) ||
		!(
			element instanceof HTMLDivElement || element instanceof HTMLSpanElement
		) ||
		(style.backgroundImage === 'none' &&
			(style.backgroundClip !== 'border-box' ||
				style.backgroundColor === 'rgba(0, 0, 0, 0)')) ||
		style.borderWidth !== '0px' ||
		style.boxShadow !== 'none' ||
		style.outlineStyle !== 'none' ||
		style.clipPath !== 'none' ||
		style.filter !== 'none' ||
		style.backdropFilter !== 'none' ||
		style.maskImage !== 'none' ||
		style.opacity !== '1' ||
		style.mixBlendMode !== 'normal' ||
		!/^rgba?\(/.test(style.backgroundColor) ||
		![width, height, left, top].every(Number.isInteger) ||
		!/Chrome\/|Chromium\//.test(
			element.ownerDocument.defaultView?.navigator.userAgent ?? '',
		) ||
		ctx.globalAlpha !== 1
	)
		return false;

	// Whole-pixel translation preserves the coverage of the image.
	const matrix = ctx.getTransform();
	if (
		matrix.a <= 0 ||
		matrix.d !== matrix.a ||
		matrix.b !== 0 ||
		matrix.c !== 0 ||
		!Number.isInteger(matrix.e) ||
		!Number.isInteger(matrix.f)
	)
		return false;

	// Paint the curve and gradient together. Applying a second canvas clip
	// changes edge coverage, especially on translucent stops.
	if (style.backgroundImage !== 'none') {
		if (!needsGradientImage(style.backgroundImage)) return false;
		const gradient = await getGradientImage({
			element,
			style,
			rect,
			backgroundColor: style.backgroundColor,
			scale: matrix.a,
			rounded: true,
		});
		if (!gradient) return false;
		ctx.drawImage(gradient, left, top, width, height);
		return true;
	}

	if (matrix.a !== 1) return false;
	const shape = style.getPropertyValue('corner-shape');
	const uniform =
		rx > 0 &&
		ry > 0 &&
		['', 'round', 'superellipse(1)'].includes(shape) &&
		Object.values(corners).every(
			(c) => c.horizontal === rx && c.vertical === ry,
		);
	const color = style.backgroundColor;
	const simple = uniform && /^rgb\(\d+, \d+, \d+\)$/.test(color);
	// Moving the same box should not require serializing CSS again.
	const key = simple
		? `rect:${width}:${height}:${rx}:${ry}:${color}`
		: `box:${width}:${height}:${color}:${style.borderRadius}:${shape}`;
	const previous = cache.get(element);
	let image = previous?.image;
	if (!image || previous?.key !== key) {
		let paint: string;
		if (simple) {
			paint = `<rect width="${width}" height="${height}" rx="${rx}" ry="${ry}" fill="${color}"/>`;
		} else {
			// A single SVG rect cannot describe per-corner radii or CSS corner shapes.
			// Serialize only the computed paint, never the element or its children.
			const box = document.createElement('div');
			Object.assign(box.style, {
				width: width + 'px',
				height: height + 'px',
				backgroundColor: color,
				borderRadius: style.borderRadius,
			});
			box.style.setProperty('corner-shape', shape);
			paint = `<foreignObject width="${width}" height="${height}">${new XMLSerializer().serializeToString(box)}</foreignObject>`;
		}

		const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${paint}</svg>`;
		image = new Image();
		image.src = 'data:image/svg+xml,' + encodeURIComponent(markup);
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
