import type {VisibilitySnapshot} from '../internal-state';
import {parseBoxShadow} from './draw-box-shadow';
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
	const left = area.x - dimensions.x;
	const top = area.y - dimensions.y;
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
	ctx,
	element,
	style,
	dimensions,
	totalMatrix,
	parentRect,
	opacity,
	visibility,
}: {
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
	const left = dimensions.left + totalMatrix.e - parentRect.x;
	const top = dimensions.top + totalMatrix.f - parentRect.y;
	if (
		!(
			element instanceof HTMLDivElement || element instanceof HTMLSpanElement
		) ||
		width <= 0 ||
		height <= 0 ||
		![width, height, left, top].every(Number.isInteger) ||
		style.backgroundClip !== 'border-box' ||
		style.backgroundImage !== 'none' ||
		style.borderWidth !== '0px' ||
		style.outlineStyle !== 'none' ||
		style.clipPath !== 'none' ||
		style.filter !== 'none' ||
		style.backdropFilter !== 'none' ||
		!/Chrome\/|Chromium\//.test(
			element.ownerDocument.defaultView?.navigator.userAgent ?? '',
		) ||
		!ctx.getTransform().isIdentity ||
		ctx.globalAlpha !== 1
	)
		return null;
	let x = 0;
	let y = 0;
	let right = 0;
	let bottom = 0;
	for (const shadow of parseBoxShadow(style.boxShadow)) {
		if (shadow.inset) continue;
		const extent = 2 * shadow.blurRadius + Math.max(0, shadow.spreadRadius);
		x = Math.max(x, Math.ceil(extent - shadow.offsetX));
		y = Math.max(y, Math.ceil(extent - shadow.offsetY));
		right = Math.max(right, Math.ceil(extent + shadow.offsetX));
		bottom = Math.max(bottom, Math.ceil(extent + shadow.offsetY));
	}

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
		borderRadius: style.borderRadius,
		boxShadow: style.boxShadow,
		opacity: String(opacity),
	});
	box.style.setProperty('corner-shape', style.getPropertyValue('corner-shape'));
	const fill =
		visibility && style.overflow === 'hidden' && style.borderRadius !== '0px'
			? getClippedFill(element, dimensions, visibility)
			: null;
	if (fill) {
		box.style.overflow = 'hidden';
		box.appendChild(fill);
	}

	const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="${w}" height="${h}">${new XMLSerializer().serializeToString(box)}</foreignObject></svg>`;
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
