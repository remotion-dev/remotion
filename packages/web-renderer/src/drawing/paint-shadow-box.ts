import type {VisibilitySnapshot} from '../internal-state';
import {scalePixelLengths} from './background-image-rect';
import {getShadowOutsets, parseBoxShadow} from './draw-box-shadow';
import {hasLocalLayers, needsGradientRaster} from './inset-paint';
import {isSingleBackgroundFill} from './opacity';

const images = new WeakMap<
	Element,
	{markup: string; image: HTMLImageElement}
>();

// A canvas clip and a CSS rounded overflow clip cover different fractions
// of corner pixels. Paint the two fills together only when the child has
// no independent paint or stacking operations.
const getClippedFill = (
	element: Element,
	dimensions: DOMRect,
	visibility: VisibilitySnapshot,
	parentStyle: CSSStyleDeclaration,
) => {
	const child = element.firstElementChild;
	if (
		element.childNodes.length !== 1 ||
		!(child instanceof HTMLElement) ||
		visibility.get(child) !== 'visible' ||
		child.offsetParent !== element
	)
		return null;
	const style = getComputedStyle(child);
	if (
		!isSingleBackgroundFill(child, style) ||
		style.display !== 'block' ||
		!['static', 'relative', 'absolute'].includes(style.position) ||
		child.getClientRects().length !== 1 ||
		style.opacity !== '1' ||
		style.mixBlendMode !== 'normal' ||
		style.filter !== 'none' ||
		style.maskImage !== 'none' ||
		style.transform !== 'none' ||
		style.translate !== 'none' ||
		style.rotate !== 'none' ||
		style.scale !== 'none' ||
		style.offsetPath !== 'none' ||
		style.zIndex !== 'auto' ||
		style.zoom !== '1' ||
		style.content !== 'normal' ||
		child.shadowRoot !== null ||
		getComputedStyle(child, '::before').content !== 'none' ||
		getComputedStyle(child, '::after').content !== 'none'
	)
		return null;
	const area = child.getBoundingClientRect();
	// The measured bounds start at the border edge. The clone positions
	// its absolute child from the padding edge.
	const left = area.x - dimensions.x - parseFloat(parentStyle.borderLeftWidth);
	const top = area.y - dimensions.y - parseFloat(parentStyle.borderTopWidth);
	if (
		area.width <= 0 ||
		area.height <= 0 ||
		![left, top, area.width, area.height].every(Number.isInteger)
	)
		return null;
	const fill = document.createElement('div');
	Object.assign(fill.style, {
		position: 'absolute',
		left: left + 'px',
		top: top + 'px',
		width: area.width + 'px',
		height: area.height + 'px',
		backgroundColor: style.backgroundColor,
	});
	return fill;
};

// Preserve Chromium's CSS blur kernel and corner coverage by painting the
// background, inset and outer shadows in one isolated image. Only carry
// computed paint properties, never the original subtree or resource URLs.
export const prepareShadowBox = async ({
	filter,
	ctx,
	element,
	style,
	dimensions,
	totalMatrix,
	parentRect,
	opacity,
	visibility,
}: {
	filter: string | null;
	ctx: OffscreenCanvasRenderingContext2D;
	element: Element;
	style: CSSStyleDeclaration;
	dimensions: DOMRect;
	totalMatrix: DOMMatrix;
	parentRect: DOMRect;
	opacity: number;
	visibility: VisibilitySnapshot | null;
}) => {
	const {width, height} = dimensions;
	const zoom = element.currentCSSZoom ?? 1;
	const shape = style.getPropertyValue('corner-shape');
	const chromium = /Chrome\/|Chromium\//.test(
		element.ownerDocument.defaultView?.navigator.userAgent ?? '',
	);
	// Paint the gradient and its shadow together to share corner coverage.
	const gradient =
		chromium &&
		zoom === 1 &&
		needsGradientRaster(style.backgroundImage) &&
		hasLocalLayers(style.backgroundImage) &&
		style.backgroundAttachment === 'scroll';
	const customCorners =
		shape && shape !== 'round' && shape !== 'superellipse(1)';
	const left = dimensions.left + totalMatrix.e - parentRect.x;
	const top = dimensions.top + totalMatrix.f - parentRect.y;
	if (
		!(
			element instanceof HTMLDivElement || element instanceof HTMLSpanElement
		) ||
		width <= 0 ||
		height <= 0 ||
		// Ordinary zoomed shadows use the canvas path. It only draws round corners.
		(zoom !== 1 && !customCorners && !style.borderRadius.includes('(')) ||
		![width, height, left, top].every(Number.isInteger) ||
		style.backgroundClip !== 'border-box' ||
		(style.backgroundImage !== 'none' && !gradient) ||
		(style.borderWidth !== '0px' &&
			(!gradient || style.borderImageSource !== 'none')) ||
		style.outlineStyle !== 'none' ||
		style.clipPath !== 'none' ||
		(filter ? !chromium : style.filter !== 'none') ||
		style.backdropFilter !== 'none' ||
		(!customCorners && !chromium) ||
		!ctx.getTransform().isIdentity ||
		ctx.globalAlpha !== 1
	)
		return null;
	// Layout is already zoomed. Scale absolute CSS lengths exactly once,
	// leaving percentages relative to the measured border box.
	const boxShadow = scalePixelLengths(style.boxShadow, zoom);
	const {x, y, right, bottom} = getShadowOutsets(boxShadow, 'ordinary');
	const w = width + x + right;
	const h = height + y + bottom;
	if (w > 4096 || h > 4096) return null;
	const box = document.createElement('div');
	Object.assign(box.style, {
		position: 'absolute',
		left: x + 'px',
		top: y + 'px',
		width: width + 'px',
		height: height + 'px',
		backgroundColor: style.backgroundColor,
		...(gradient
			? {
					borderStyle: style.borderStyle,
					borderWidth: style.borderWidth,
					borderColor: style.borderColor,
					color: style.color,
					backgroundImage: style.backgroundImage,
					backgroundOrigin: style.backgroundOrigin,
					backgroundSize: style.backgroundSize,
					backgroundPosition: style.backgroundPosition,
					backgroundRepeat: style.backgroundRepeat,
					backgroundBlendMode: style.backgroundBlendMode,
					boxSizing: 'border-box',
					padding: style.padding,
				}
			: {}),
		borderRadius: scalePixelLengths(style.borderRadius, zoom),
		boxShadow: chromium ? boxShadow : 'none',
		opacity: String(opacity),
		filter: filter ?? 'none',
	});
	let behind = '';
	if (!chromium) {
		// WebKit paints the Y offset upside down in SVG image shadows. Place
		// hard silhouettes explicitly, preserving the same authored corners.
		const shadows = parseBoxShadow(boxShadow);
		if (
			opacity !== 1 ||
			!style.backgroundColor.startsWith('rgb(') ||
			!shadows.length ||
			shadows.some(
				(shadow) => shadow.inset || shadow.blurRadius || shadow.spreadRadius,
			)
		)
			return null;

		for (const {offsetX, offsetY, color} of shadows.reverse()) {
			const copy = box.cloneNode(false) as HTMLDivElement;
			copy.style.left = x + offsetX + 'px';
			copy.style.top = y + offsetY + 'px';
			copy.style.backgroundColor = color;
			copy.setAttribute(
				'style',
				copy.style.cssText + ';corner-shape:' + shape + ';',
			);
			behind += new XMLSerializer().serializeToString(copy);
		}
	}

	const fill =
		visibility && style.overflow === 'hidden' && style.borderRadius !== '0px'
			? getClippedFill(element, dimensions, visibility, style)
			: null;
	if (fill) {
		box.style.overflow = 'hidden';
		box.appendChild(fill);
	}

	// Keep the longhands separate. WebKit can serialize a corner
	// shorthand that loses the bevel when parsed in an SVG image.
	if (customCorners)
		box.setAttribute(
			'style',
			box.style.cssText + ';corner-shape:' + shape + ';',
		);
	const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="${w}" height="${h}">${behind}${new XMLSerializer().serializeToString(box)}</foreignObject></svg>`;
	const prev = images.get(element);
	let image = prev?.image;
	if (!image || prev?.markup !== markup) {
		image = new Image();
		image.src = 'data:image/svg+xml,' + encodeURIComponent(markup);
		try {
			await image.decode();
		} catch {
			return null;
		}

		images.set(element, {markup, image});
	}

	return {
		draw: () => ctx.drawImage(image, left - x, top - y),
		includesChild: fill !== null,
	};
};
