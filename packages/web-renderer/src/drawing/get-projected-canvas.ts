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
	const canvas = host.firstChild;
	if (
		!(canvas instanceof HTMLCanvasElement) ||
		canvas.nextSibling ||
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
		style.display === 'none' ||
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
