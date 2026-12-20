import type {BorderRadiusCorners} from './border-radius';
import {hasLocalLayers} from './inset-paint';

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
	const outlined = style.outlineStyle !== 'none';
	const {horizontal: rx, vertical: ry} = corners.topLeft;
	if (
		!(width > 0 && height > 0) ||
		!(
			element instanceof HTMLDivElement || element instanceof HTMLSpanElement
		) ||
		style.borderWidth !== '0px' ||
		style.boxShadow !== 'none' ||
		(outlined &&
			(style.outlineStyle === 'auto' || (element.currentCSSZoom ?? 1) !== 1)) ||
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
		!Number.isInteger(left * matrix.a + matrix.e) ||
		!Number.isInteger(top * matrix.d + matrix.f)
	)
		return false;

	// Paint a stack and its rounded edge in one pass. Clipping each layer
	// separately increases coverage at partially transparent edge pixels.
	const gradient = style.backgroundImage !== 'none';
	if (gradient) {
		if (
			style.backgroundClip.includes('text') ||
			!hasLocalLayers(style.backgroundImage) ||
			style.backgroundAttachment
				.split(',')
				.some((value) => value.trim() !== 'scroll')
		)
			return false;
	} else if (
		matrix.a !== 1 ||
		style.backgroundClip !== 'border-box' ||
		(!outlined && style.backgroundColor === 'rgba(0, 0, 0, 0)')
	)
		return false;
	// The outline extends beyond the border box. Expand only the SVG viewport
	// so the corner radii and background keep their original dimensions.
	const outset = outlined
		? Math.max(
				0,
				Math.ceil(
					parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset),
				),
			)
		: 0;
	// Fractional outline padding would move the image off the device pixel grid.
	if (!Number.isInteger(outset * matrix.a)) return false;
	const paintWidth = width + 2 * outset;
	const paintHeight = height + 2 * outset;
	const w = paintWidth * matrix.a;
	const h = paintHeight * matrix.a;
	if (
		(gradient || outlined) &&
		(!Number.isInteger(w) ||
			!Number.isInteger(h) ||
			w > 8192 ||
			h > 8192 ||
			w * h > 16777216)
	)
		return false;
	const shape = style.getPropertyValue('corner-shape');
	const uniform =
		rx > 0 &&
		ry > 0 &&
		['', 'round', 'superellipse(1)'].includes(shape) &&
		Object.values(corners).every(
			(c) => c.horizontal === rx && c.vertical === ry,
		);
	const color = style.backgroundColor;
	const simple =
		!outlined && !gradient && uniform && /^rgb\(\d+, \d+, \d+\)$/.test(color);
	// Keep the CSS paint origin for gradients to preserve edge rounding.
	const layers =
		gradient || outlined
			? {
					position: 'absolute',
					left: left + 'px',
					top: top + 'px',
					color: style.color,
					outline: style.outline,
					outlineOffset: style.outlineOffset,
					backgroundImage: style.backgroundImage,
					backgroundSize: style.backgroundSize,
					backgroundPosition: style.backgroundPosition,
					backgroundRepeat: style.backgroundRepeat,
					backgroundBlendMode: style.backgroundBlendMode,
					backgroundOrigin: style.backgroundOrigin,
					backgroundClip: style.backgroundClip,
					padding: style.padding,
					boxSizing: 'border-box',
				}
			: null;
	const key = simple
		? `rect:${width}:${height}:${rx}:${ry}:${color}`
		: `box:${width}:${height}:${color}:${style.borderRadius}:${shape}:${w}:${h}:${JSON.stringify(layers)}`;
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
				...layers,
				backgroundColor: color,
				borderRadius: style.borderRadius,
			});
			box.style.setProperty('corner-shape', shape);
			paint = `<foreignObject overflow="visible" width="${width}" height="${height}">${new XMLSerializer().serializeToString(box)}</foreignObject>`;
		}

		const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${layers ? left - outset : 0} ${layers ? top - outset : 0} ${paintWidth} ${paintHeight}">${paint}</svg>`;
		image = new Image();
		image.src = 'data:image/svg+xml,' + encodeURIComponent(markup);
		try {
			await image.decode();
		} catch {
			return false;
		}

		cache.set(element, {key, image});
	}

	ctx.drawImage(image, left - outset, top - outset, paintWidth, paintHeight);
	return true;
};
