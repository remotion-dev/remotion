import {containsLayoutSubtreeCanvas} from '../html-in-canvas';
import {getBackdropBlurPlan} from './draw-backdrop-filter';
import {createsStackingContext} from './isolation';
import {hasUrlMaskImage} from './mask-image';
import {getOverlayBlur} from './overlay-blur';
import {canRoundBackdrop} from './round-backdrop';

const hasOpaqueStage = (
	root: HTMLElement,
	panel: HTMLElement,
	rect: DOMRect,
) => {
	const stage = panel.parentElement;
	if (
		!stage ||
		stage.parentElement !== root ||
		!(stage instanceof HTMLDivElement)
	)
		return false;
	const style = getComputedStyle(stage);
	if (
		!style.backgroundColor.startsWith('rgb(') ||
		style.backgroundClip !== 'border-box' ||
		style.borderRadius !== '0px' ||
		style.visibility !== 'visible' ||
		style.clip !== 'auto' ||
		// The overlay is painted outside the stage clip. Keep native paint
		// when borders or scrollbar gutters reduce the visible area.
		(style.overflow !== 'visible' &&
			(style.borderWidth !== '0px' ||
				stage.clientWidth !== stage.offsetWidth ||
				stage.clientHeight !== stage.offsetHeight)) ||
		style.display === 'contents' ||
		style.isolation !== 'auto'
	)
		return false;
	const bounds = stage.getBoundingClientRect();
	return (
		rect.left >= bounds.left &&
		rect.top >= bounds.top &&
		rect.right <= bounds.right &&
		rect.bottom <= bounds.bottom
	);
};

const supportsBlur = (
	root: HTMLElement,
	panel: Element,
	style: CSSStyleDeclaration,
	scale: number,
) => {
	if (
		!(panel instanceof HTMLElement) ||
		(panel.currentCSSZoom ?? 1) !== 1 ||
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
			// The DOM composer only clips descendants for overflow: hidden.
			(node !== panel &&
				paint.overflow !== 'visible' &&
				paint.overflow !== 'hidden') ||
			paint.opacity !== '1' ||
			paint.filter !== 'none' ||
			paint.clip !== 'auto' ||
			paint.clipPath !== 'none' ||
			paint.maskImage !== 'none' ||
			paint.mixBlendMode !== 'normal' ||
			paint.transform !== 'none' ||
			paint.rotate !== 'none' ||
			paint.scale !== 'none' ||
			paint.translate !== 'none' ||
			paint.offsetPath !== 'none' ||
			// An ancestor can establish a backdrop root before a filter or
			// opacity animation has changed its computed value.
			(node !== panel && createsStackingContext(node))
		)
			return false;
	}

	const frame = root.getBoundingClientRect();
	const rect = panel.getBoundingClientRect();
	if (radius > 0 && !hasOpaqueStage(root, panel, rect)) return false;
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
export const getCapturePlan = (root: HTMLElement, scale: number) => {
	const children = root.querySelectorAll('*');
	let blur = false;
	let unsupported = false;
	for (let i = -1; i < children.length; i++) {
		const node = i === -1 ? root : children[i];
		const style = getComputedStyle(node);
		// A blending descendant can isolate a blur panel on a transparent layer.
		if (
			style.mixBlendMode !== 'normal' ||
			(style.zIndex !== 'auto' && Number(style.zIndex) !== 0)
		)
			unsupported = true;
		if (hasUrlMaskImage(style))
			return {
				reason:
					'URL masks are loaded by the built-in DOM composer to guarantee deterministic rendering.',
				overlay: null,
			};
		if (
			!unsupported &&
			style.backdropFilter &&
			style.backdropFilter !== 'none'
		) {
			blur = true;
			unsupported = !supportsBlur(root, node, style, scale);
		}
	}

	if (!blur || unsupported || containsLayoutSubtreeCanvas(root)) return null;
	return {
		reason:
			'The built-in DOM composer is used to match Chromium backdrop blur.',
		overlay: getOverlayBlur(root, scale),
	};
};
