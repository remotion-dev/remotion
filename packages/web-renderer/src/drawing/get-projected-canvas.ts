import {parseBorderRadius} from './border-radius';
import {
	calculateObjectFit,
	getVisibleOverflow,
	parseObjectFit,
} from './calculate-object-fit';
import {isBackdropColorFilter} from './draw-backdrop-filter';
import {fitsCropBudget} from './draw-cropped-image';
import {isColorTransparent} from './get-background-fill';
import {isPlainBox} from './opacity';

// A matching rectangular clip adds no pixels. Color filters can be
// applied after projection when the wrapper paints only the bitmap.
export const isCanvasWrapper = (host: Element, style: CSSStyleDeclaration) =>
	host instanceof HTMLDivElement &&
	host.firstElementChild instanceof HTMLCanvasElement &&
	style.mixBlendMode === 'normal' &&
	(style.overflow === 'hidden' ||
		(style.overflow === 'visible' && isBackdropColorFilter(style.filter))) &&
	style.clip === 'auto' &&
	isPlainBox(host, style) &&
	isColorTransparent(style.backgroundColor);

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
	const composed = !direct && !isCanvasWrapper(host, parent);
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
		canvas.width === 0 ||
		canvas.height === 0 ||
		(composed &&
			(canvas.width <= width ||
				canvas.height <= height ||
				canvas.width / width !== canvas.height / height)) ||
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
		(composed &&
			(style.objectFit !== 'fill' || style.objectPosition !== '50% 50%')) ||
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
	if (!direct) {
		const box = host.getBoundingClientRect();
		const child = canvas.getBoundingClientRect();
		if (
			child.width !== box.width ||
			child.height !== box.height ||
			child.x !== box.x ||
			child.y !== box.y
		)
			return null;
	}

	// Keep the fitted bitmap's origin and scale. The visible rectangle can
	// start between source texels, even with integer CSS dimensions.
	const fit = calculateObjectFit({
		containerSize: new DOMRect(0, 0, width, height),
		intrinsicSize: canvas,
		zoom: canvas.currentCSSZoom ?? 1,
		objectFit: parseObjectFit(style.objectFit),
		objectPosition: style.objectPosition,
		snapOrigin: {left: 0, top: 0},
		quantizePosition: false,
		contentOffset: null,
		visibleOverflow: getVisibleOverflow(style, navigator.userAgent),
	});
	// The regular layer already snaps fitted crops with no resize.
	// With object-fit:none, a fractional position can still resample
	// the bitmap before projection. Keep overflow on the layer path.
	if (
		fit.destWidth <= 0 ||
		fit.destHeight <= 0 ||
		fit.destX < 0 ||
		fit.destY < 0 ||
		fit.destX + fit.destWidth > width ||
		fit.destY + fit.destHeight > height ||
		((canvas.width !== width || canvas.height !== height) &&
			(style.objectFit !== 'none' || fit.pixelAligned) &&
			fit.bitmap.width === canvas.width &&
			fit.bitmap.height === canvas.height)
	)
		return null;
	return {
		canvas,
		bitmap: fit.bitmap,
		source: new DOMRect(
			fit.sourceX,
			fit.sourceY,
			fit.sourceWidth,
			fit.sourceHeight,
		),
	};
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
		visibility.get(canvas) !== 'visible'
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
	if (!overlay) {
		const corners = parseBorderRadius({
			borderRadius: style.borderRadius,
			width: box.width,
			height: box.height,
		});
		return Object.values(corners).some(
			({horizontal, vertical}) => horizontal > 0 && vertical > 0,
		);
	}

	const paint = getComputedStyle(overlay);
	if (
		visibility.get(overlay) !== 'visible' ||
		paint.contentVisibility === 'hidden' ||
		paint.clip !== 'auto' ||
		paint.clipPath !== 'none' ||
		paint.transform !== 'none' ||
		paint.opacity === '0' ||
		paint.filter !== 'none' ||
		paint.backdropFilter !== 'none' ||
		paint.mixBlendMode !== 'normal' ||
		// The transparency helper only recognizes computed RGB colors.
		// Unknown alpha must not cost the underlying canvas its resolution.
		!/^rgba?\(/.test(paint.backgroundColor) ||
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
