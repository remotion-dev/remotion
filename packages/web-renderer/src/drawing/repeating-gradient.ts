import {splitAtTopLevel} from './background-image-rect';
import {hasLocalLayers} from './inset-paint';
import {svgStylesBeforeFilter} from './preserve-svg-style-selectors';
import {
	hasBlendingDescendants,
	turnSvgIntoDrawable,
} from './turn-svg-into-drawable';

// A comma inside a color function or between stops is not a layer boundary.
export const needsGradientImage = (image: string) =>
	image.includes('repeating-') ||
	image.includes('conic-gradient(') ||
	(image.includes('radial-gradient(') &&
		splitAtTopLevel(image, ',').length > 1);

export const isSvgGradientGroup = (element: Node, image: string) =>
	element instanceof SVGSVGElement &&
	(needsGradientImage(image) || image.startsWith('radial-gradient('));

const images = new WeakMap<Element, {key: string; image: HTMLImageElement}>();

// Delegate tile painting to CSS, including negative stops, transparent
// periods and layered tiles. Only paint the background, never the subtree.
export const getGradientImage = async ({
	element,
	style,
	rect,
	backgroundColor,
	scale,
}: {
	element: Element;
	style: CSSStyleDeclaration;
	rect: DOMRect;
	backgroundColor: string;
	scale: number;
}) => {
	const {width, height} = rect;
	const original =
		element instanceof SVGSVGElement
			? svgStylesBeforeFilter.get(element)
			: undefined;
	const geometry = original ?? style;
	const {color, backgroundImage} = geometry;
	if (
		!hasLocalLayers(backgroundImage) ||
		geometry.backgroundClip.includes('text') ||
		geometry.backgroundAttachment
			.split(',')
			.some((value) => value.trim() !== 'scroll')
	)
		return null;
	// A separately painted background is invisible to blend operations
	// inside the serialized SVG. Keep the two in the same image.
	if (element instanceof SVGSVGElement && hasBlendingDescendants(element))
		return null;
	const w = Math.ceil(width * scale);
	const h = Math.ceil(height * scale);
	if (w <= 0 || h <= 0 || w > 8192 || h > 8192 || w * h > 16777216) return null;
	// Preserve the CSS paint origin. Re-basing a gradient at (0, 0)
	// can change rounding on sharp stops and at repeated tile edges.
	const paint = {
		position: 'absolute',
		left: rect.left + 'px',
		top: rect.top + 'px',
		// Avoid filtering the seams of repeated tiles inside the SVG image.
		imageRendering: 'pixelated',
		width: width + 'px',
		height: height + 'px',
		boxSizing: 'border-box',
		borderStyle: 'solid',
		borderColor: 'transparent',
		borderWidth: geometry.borderWidth,
		// A single radial gradient is still clipped by the caller.
		borderRadius: needsGradientImage(backgroundImage)
			? geometry.borderRadius
			: '0px',
		padding: geometry.padding,
		color,
		backgroundImage,
		backgroundColor: original?.backgroundColor ?? backgroundColor,
		backgroundClip: geometry.backgroundClip,
		backgroundOrigin: geometry.backgroundOrigin,
		backgroundPosition: geometry.backgroundPosition,
		backgroundSize: geometry.backgroundSize,
		backgroundRepeat: geometry.backgroundRepeat,
		backgroundBlendMode: geometry.backgroundBlendMode,
	};
	const key = JSON.stringify([w, h, paint]);
	const cached = images.get(element);
	if (cached?.key === key) return cached.image;
	const ns = 'http://www.w3.org/2000/svg';
	const svg = document.createElementNS(ns, 'svg');
	svg.setAttribute('width', String(w));
	svg.setAttribute('height', String(h));
	svg.setAttribute('viewBox', `${rect.left} ${rect.top} ${width} ${height}`);
	if (w * height !== h * width) svg.setAttribute('preserveAspectRatio', 'none');

	const foreign = document.createElementNS(ns, 'foreignObject');
	foreign.setAttribute('overflow', 'visible');
	foreign.setAttribute('width', String(width));
	foreign.setAttribute('height', String(height));
	const box = document.createElement('div');
	Object.assign(box.style, paint);
	foreign.appendChild(box);
	svg.appendChild(foreign);
	// A page may block data images. Leave the canvas fallback available
	// and do not cache a failed load.
	const image = await turnSvgIntoDrawable(svg, new Set(), null).catch(
		() => null,
	);
	if (!image) return null;
	images.set(element, {key, image});
	return image;
};
