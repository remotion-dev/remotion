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
	let canvas: HTMLCanvasElement | null = null;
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
		canvas.width <= width ||
		canvas.height <= height ||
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
	const style = getComputedStyle(canvas);
	if (
		style.contentVisibility === 'hidden' ||
		canvas.style.visibility === 'hidden' ||
		canvas.style.visibility === 'collapse' ||
		style.opacity !== '1' ||
		style.transform !== 'none' ||
		style.translate !== 'none' ||
		style.rotate !== 'none' ||
		style.scale !== 'none' ||
		style.offsetPath !== 'none' ||
		style.objectFit !== 'fill' ||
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
	const box = host.getBoundingClientRect();
	const child = canvas.getBoundingClientRect();
	return child.width === box.width &&
		child.height === box.height &&
		child.x === box.x &&
		child.y === box.y
		? canvas
		: null;
};

// Chromium flattens a clipped canvas with its rounded mask or a painted
// overlay at layout resolution before tilting the group. A lone rectangular
// bitmap can instead be sampled directly from its backing store.
export const isClippedCanvasGroup = (
	host: Element,
	style: CSSStyleDeclaration,
	visibility: WeakMap<Element, string>,
) => {
	const canvas = host.firstElementChild;
	if (
		!(canvas instanceof HTMLCanvasElement) ||
		host.childElementCount > 2 ||
		style.overflow !== 'hidden' ||
		style.padding !== '0px' ||
		host.shadowRoot ||
		visibility.get(canvas) === 'hidden'
	)
		return false;
	const bitmap = getComputedStyle(canvas);
	if (
		bitmap.transform !== 'none' ||
		bitmap.translate !== 'none' ||
		bitmap.scale !== 'none' ||
		bitmap.rotate !== 'none' ||
		bitmap.filter !== 'none' ||
		bitmap.opacity !== '1' ||
		bitmap.maskImage !== 'none' ||
		bitmap.clipPath !== 'none' ||
		bitmap.imageRendering !== 'auto'
	)
		return false;
	const box = host.getBoundingClientRect();
	const child = canvas.getBoundingClientRect();
	if (
		!box.width ||
		!box.height ||
		box.x !== child.x ||
		box.y !== child.y ||
		box.width !== child.width ||
		box.height !== child.height
	)
		return false;
	const overlay = canvas.nextElementSibling;
	if (!overlay) return style.borderRadius !== '0px';
	const paint = getComputedStyle(overlay);
	if (
		visibility.get(overlay) === 'hidden' ||
		paint.contentVisibility === 'hidden' ||
		paint.clipPath !== 'none' ||
		paint.transform !== 'none' ||
		paint.opacity !== '1' ||
		paint.filter !== 'none' ||
		paint.backdropFilter !== 'none' ||
		paint.mixBlendMode !== 'normal' ||
		isColorTransparent(paint.backgroundColor)
	)
		return false;
	const area = overlay.getBoundingClientRect();
	return (
		area.width > 0 &&
		area.height > 0 &&
		area.left < box.right &&
		area.right > box.left &&
		area.top < box.bottom &&
		area.bottom > box.top
	);
};
