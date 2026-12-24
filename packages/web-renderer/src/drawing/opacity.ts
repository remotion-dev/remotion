import type {VisibilitySnapshot} from '../internal-state';
import {drawImageThroughReadbackCanvas} from './draw-dom-element';
import {hasGeneratedBoxes} from './generated-boxes';
import {hasHardImageEdges} from './has-hard-image-edges';

// Accelerated Chromium rounds half-transparent black on white to 128
// for CSS groups and pattern fills, but to 127 for drawImage. Software
// Chromium composites CSS groups like drawImage instead. Probe once on
// a disposable canvas so we never read pixels back from the export.
let usePattern: boolean | undefined;
const preferPattern = () => {
	if (usePattern !== undefined) return usePattern;
	const source = new OffscreenCanvas(1, 1).getContext('2d');
	const sample = new OffscreenCanvas(2, 1).getContext('2d');
	if (!source || !sample) return false;
	source.fillRect(0, 0, 1, 1);
	const pattern = sample.createPattern(source.canvas, 'repeat');
	if (!pattern) return false;
	sample.fillStyle = 'white';
	sample.fillRect(0, 0, 2, 1);
	sample.globalAlpha = 0.5;
	sample.drawImage(source.canvas, 0, 0);
	sample.fillStyle = pattern;
	sample.fillRect(1, 0, 1, 1);
	const {data} = sample.getImageData(0, 0, 2, 1);
	usePattern = data[0] === 127 && data[4] === 128;
	return usePattern;
};

export const drawOpacityGroup = (
	context: OffscreenCanvasRenderingContext2D,
	drawable: OffscreenCanvas,
	{
		left,
		top,
		scale,
		generated,
		projection,
	}: {
		left: number;
		top: number;
		scale: number;
		generated: boolean;
		projection: DOMMatrix | null;
	},
) => {
	if (!generated && !projection && !preferPattern()) return false;
	if (!Number.isInteger(left * scale) || !Number.isInteger(top * scale)) {
		// The fractional cutout can cancel a translation on the parent
		// canvas. Test the final device origin before rejecting the pattern.
		const m = context.getTransform();
		if (
			m.a !== scale ||
			m.d !== scale ||
			m.b !== 0 ||
			m.c !== 0 ||
			!Number.isInteger(left * scale + m.e) ||
			!Number.isInteger(top * scale + m.f)
		)
			return false;
	}

	const pattern = context.createPattern(drawable, 'no-repeat');
	if (!pattern) return false;
	context.save();
	// Software Chromium truncates the alpha of a transformed render pass
	// to a byte. A pure translation instead uses ordinary layer opacity.
	if (
		projection &&
		hasHardImageEdges() &&
		!projection.translate(-projection.m41, -projection.m42, -projection.m43)
			.isIdentity
	) {
		context.globalAlpha = Math.floor(context.globalAlpha * 255) / 255;
	}

	context.translate(left, top);
	// The pattern already contains device pixels at the export scale.
	if (scale !== 1) context.scale(1 / scale, 1 / scale);
	context.fillStyle = pattern;
	context.fillRect(0, 0, drawable.width, drawable.height);
	context.restore();
	return true;
};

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

export const hasPlainBoxGeometry = (
	element: Element,
	style: CSSStyleDeclaration,
) =>
	(element instanceof HTMLDivElement || element instanceof HTMLSpanElement) &&
	style.backgroundClip === 'border-box' &&
	style.borderWidth === '0px' &&
	style.boxShadow === 'none' &&
	style.outlineStyle === 'none' &&
	style.clipPath === 'none' &&
	style.backdropFilter === 'none' &&
	style.willChange === 'auto';

export const hasPlainBoxPaint = (
	element: Element,
	style: CSSStyleDeclaration,
) => style.backgroundImage === 'none' && hasPlainBoxGeometry(element, style);

export const isPlainBox = (element: Element, style: CSSStyleDeclaration) =>
	style.borderRadius === '0px' && hasPlainBoxPaint(element, style);

export const isSingleBackgroundFill = (
	element: Element,
	style: CSSStyleDeclaration,
) =>
	!element.hasChildNodes() &&
	isPlainBox(element, style) &&
	!hasGeneratedBoxes(element);

// Chromium can distribute opacity to a single paint operation. An
// overflow clip or a second paint still needs an isolated group.
export const wrapsSingleFill = (
	element: Element,
	style: CSSStyleDeclaration,
	visibility: VisibilitySnapshot,
) => {
	let wrapper = element;
	let box = style;
	while (wrapper.childNodes.length === 1) {
		const child = wrapper.firstElementChild;
		if (!child || box.overflow !== 'visible' || !isPlainBox(wrapper, box))
			return false;
		// A hidden wrapper contributes no background, but a descendant can
		// explicitly restore visibility and paint through the opacity group.
		if (
			box.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
			visibility.get(wrapper) !== 'hidden'
		)
			return false;
		const fill = getComputedStyle(child);
		if (
			fill.opacity !== '1' ||
			fill.mixBlendMode !== 'normal' ||
			fill.filter !== 'none' ||
			fill.maskImage !== 'none' ||
			fill.transform !== 'none' ||
			fill.translate !== 'none' ||
			fill.rotate !== 'none' ||
			fill.scale !== 'none' ||
			fill.overflow !== 'visible'
		)
			return false;
		if (!child.hasChildNodes()) return isSingleBackgroundFill(child, fill);
		wrapper = child;
		box = fill;
	}

	return false;
};

// WebKit doesn't expose getContextAttributes() on OffscreenCanvas.
export const solidFillSurfaces = new WeakSet<OffscreenCanvas>();

export const isWebKit = (agent: string) =>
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
