import {fitsCropBudget} from './draw-cropped-image';
import {isColorTransparent} from './get-background-fill';

// Upload the backing bitmap only when it accounts for the entire plane.
// Otherwise the composed layer owns the clipping, surrounding paint and effects.
export const getProjectedCanvas = (
	host: Element,
	parent: CSSStyleDeclaration,
	{width, height}: DOMRect,
	visibility: WeakMap<Element, string>,
) => {
	// Match the composition walk. Comments and display:none subtrees
	// contribute no paint, even when they precede the canvas. Keep text
	// and visibility:hidden siblings on the normal compositing path.
	const direct = host instanceof HTMLCanvasElement;
	let canvas: HTMLCanvasElement | null = direct ? host : null;
	for (const node of host.childNodes) {
		if (node.nodeType === Node.COMMENT_NODE) continue;
		if (!(node instanceof Element)) return null;
		if (getComputedStyle(node).display === 'none') continue;
		if (canvas || !(node instanceof HTMLCanvasElement)) return null;
		canvas = node;
	}

	if (
		!canvas ||
		width <= 0 ||
		height <= 0 ||
		(direct
			? canvas.width === width || canvas.width === 0
			: canvas.width <= width || canvas.height <= height) ||
		canvas.width / width !== canvas.height / height ||
		!fitsCropBudget(canvas.width, canvas.height) ||
		(!isColorTransparent(parent.backgroundColor) &&
			!parent.backgroundColor.startsWith('rgb(')) ||
		parent.padding !== '0px' ||
		parent.contentVisibility === 'hidden' ||
		host.shadowRoot ||
		(visibility.has(canvas) && visibility.get(canvas) !== 'visible')
	)
		return null;
	const style = direct ? parent : getComputedStyle(canvas);
	if (
		style.contentVisibility === 'hidden' ||
		canvas.style.visibility === 'hidden' ||
		canvas.style.visibility === 'collapse' ||
		style.opacity !== '1' ||
		(!direct &&
			(style.transform !== 'none' ||
				style.translate !== 'none' ||
				style.rotate !== 'none' ||
				style.scale !== 'none' ||
				style.offsetPath !== 'none')) ||
		(style.objectFit !== 'fill' &&
			!(
				direct &&
				(style.objectFit === 'cover' || style.objectFit === 'contain')
			)) ||
		style.objectPosition !== '50% 50%' ||
		style.imageRendering !== 'auto' ||
		style.mixBlendMode !== 'normal' ||
		style.filter !== 'none' ||
		style.backdropFilter !== 'none' ||
		style.borderWidth !== '0px' ||
		style.borderRadius !== '0px' ||
		style.boxShadow !== 'none' ||
		style.outlineStyle !== 'none' ||
		style.padding !== '0px' ||
		style.backgroundImage !== 'none' ||
		!isColorTransparent(style.backgroundColor) ||
		style.maskImage !== 'none' ||
		style.clipPath !== 'none' ||
		style.clip !== 'auto' ||
		style.width !== width + 'px' ||
		style.height !== height + 'px'
	)
		return null;
	if (
		getComputedStyle(host, '::before').content !== 'none' ||
		getComputedStyle(host, '::after').content !== 'none'
	)
		return null;
	if (direct) return canvas;
	const box = host.getBoundingClientRect();
	const child = canvas.getBoundingClientRect();
	return child.width === box.width &&
		child.height === box.height &&
		child.x === box.x &&
		child.y === box.y
		? canvas
		: null;
};
