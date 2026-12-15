import {drawImageThroughReadbackCanvas} from './draw-dom-element';

export const setOpacity = ({
	ctx,
	opacity,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	opacity: number;
}) => {
	const previousAlpha = ctx.globalAlpha;
	ctx.globalAlpha = previousAlpha * opacity;

	return () => {
		ctx.globalAlpha = previousAlpha;
	};
};

export const isSingleBackgroundFill = (
	element: Element,
	style: CSSStyleDeclaration,
) =>
	(element instanceof HTMLDivElement || element instanceof HTMLSpanElement) &&
	!element.hasChildNodes() &&
	style.backgroundImage === 'none' &&
	style.backgroundClip === 'border-box' &&
	style.borderRadius === '0px' &&
	style.borderWidth === '0px' &&
	style.boxShadow === 'none' &&
	style.outlineStyle === 'none' &&
	style.clipPath === 'none' &&
	style.backdropFilter === 'none' &&
	style.willChange === 'auto';

// Individual X/Y translations stay in the measured bounds. A precomposed
// leaf can also inherit a translation from outside its own layer.
export const hasTranslatedBounds = (element: Element) => {
	let node: Element | null = element;
	while (node && !node.hasAttribute('data-remotion-scaffold')) {
		const {translate, transform} = getComputedStyle(node);
		if ((translate && translate !== 'none') || transform !== 'none')
			return true;
		node = node.parentElement;
	}

	return false;
};

// WebKit doesn't expose getContextAttributes() on OffscreenCanvas.
export const solidFillSurfaces = new WeakSet<OffscreenCanvas>();

const isWebKit = (agent: string) =>
	/AppleWebKit/.test(agent) && !/Chrome|Chromium|Android/.test(agent);

// WebKit's accelerated image blend rounds translucent fills differently
// from CSS. Copy only the affected rectangle when the parent needs GPU paint.
export const drawWebKitOpacityFill = (
	agent: string,
	options: Parameters<typeof drawImageThroughReadbackCanvas>[0],
) =>
	isWebKit(agent) &&
	!solidFillSurfaces.has(options.context.canvas) &&
	drawImageThroughReadbackCanvas(options);

// For a surface made entirely of solid boxes, blend on one readback
// canvas instead of transferring the backdrop for each translucent fill.
// Keep accelerated painting for text, images and effects.
export const needsSolidFillSurface = (root: Element) => {
	const agent = root.ownerDocument.defaultView?.navigator.userAgent ?? '';
	if (
		!isWebKit(agent) ||
		!root.childElementCount ||
		root.querySelector(':not(div,span)') ||
		root.textContent?.trim()
	)
		return false;
	let translucent = false;
	for (const node of root.querySelectorAll('*')) {
		const style = getComputedStyle(node);
		if (
			style.backgroundImage !== 'none' ||
			style.backdropFilter !== 'none' ||
			style.clipPath !== 'none' ||
			style.outlineStyle !== 'none' ||
			style.filter !== 'none' ||
			style.maskImage !== 'none' ||
			style.boxShadow !== 'none' ||
			style.transform !== 'none' ||
			style.borderWidth !== '0px' ||
			style.borderRadius !== '0px' ||
			style.mixBlendMode !== 'normal'
		)
			return false;
		// A group of overlapping solid children needs the same final blend
		// as a leaf, even if the group itself has no background.
		const opacity = Number(style.opacity);
		if (opacity > 0 && opacity < 1) translucent = true;
	}

	return translucent;
};
