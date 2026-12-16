import {containsLayoutSubtreeCanvas} from '../html-in-canvas';
import {getBackdropBlurPlan} from './draw-backdrop-filter';
import {hasUrlMaskImage} from './mask-image';
import {canRoundBackdrop} from './round-backdrop';

const supportsBlur = (
	root: HTMLElement,
	panel: Element,
	style: CSSStyleDeclaration,
	scale: number,
) => {
	if (
		!(panel instanceof HTMLElement) ||
		style.visibility !== 'visible' ||
		style.backgroundImage !== 'none' ||
		style.borderWidth !== '0px' ||
		style.boxShadow !== 'none'
	)
		return false;
	const radius = parseFloat(style.borderRadius) * scale;
	if (style.borderRadius !== '0px' && !canRoundBackdrop(style, radius))
		return false;
	for (
		let node: Element | null = panel;
		node && node !== root;
		node = node.parentElement
	) {
		const paint = node === panel ? style : getComputedStyle(node);
		if (
			paint.opacity !== '1' ||
			paint.filter !== 'none' ||
			paint.clipPath !== 'none' ||
			paint.maskImage !== 'none' ||
			paint.mixBlendMode !== 'normal' ||
			paint.transform !== 'none' ||
			paint.rotate !== 'none' ||
			paint.scale !== 'none' ||
			paint.translate !== 'none' ||
			(node !== panel && paint.backdropFilter !== 'none')
		)
			return false;
	}

	const frame = root.getBoundingClientRect();
	const rect = panel.getBoundingClientRect();
	if (radius * 2 > Math.min(rect.width, rect.height) * scale) return false;
	return (
		getBackdropBlurPlan({
			filter: style.backdropFilter,
			scale,
			left: (rect.left - frame.left) * scale,
			top: (rect.top - frame.top) * scale,
			width: rect.width * scale,
			height: rect.height * scale,
			source: {width: frame.width * scale, height: frame.height * scale},
		}) !== null
	);
};

// Chromium's paint record samples backdrop blur differently from the compositor.
// Reuse the URL mask walk and only switch if every panel can use the DOM blur.
export const getDomCaptureReason = (root: HTMLElement, scale: number) => {
	const children = root.querySelectorAll('*');
	let blur = false;
	let unsupported = false;
	for (let i = -1; i < children.length; i++) {
		const node = i === -1 ? root : children[i];
		const style = getComputedStyle(node);
		if (hasUrlMaskImage(style))
			return 'URL masks are loaded by the built-in DOM composer to guarantee deterministic rendering.';
		if (
			!unsupported &&
			style.backdropFilter &&
			style.backdropFilter !== 'none'
		) {
			blur = true;
			unsupported = !supportsBlur(root, node, style, scale);
		}
	}

	return blur && !unsupported && !containsLayoutSubtreeCanvas(root)
		? 'The built-in DOM composer is used to match Chromium backdrop blur.'
		: null;
};
