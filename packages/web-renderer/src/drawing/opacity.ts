import type {VisibilitySnapshot} from '../internal-state';
import {hasHardImageEdges} from './has-hard-image-edges';

export const drawOpacityGroup = (
	context: OffscreenCanvasRenderingContext2D,
	drawable: OffscreenCanvas,
	{
		left,
		top,
		projection,
	}: {
		left: number;
		top: number;
		projection: DOMMatrix;
	},
) => {
	if (!Number.isInteger(left) || !Number.isInteger(top)) {
		// The fractional cutout can cancel a translation on the parent
		// canvas. Test the final device origin before rejecting the pattern.
		const m = context.getTransform();
		if (
			m.a !== 1 ||
			m.d !== 1 ||
			m.b !== 0 ||
			m.c !== 0 ||
			!Number.isInteger(left + m.e) ||
			!Number.isInteger(top + m.f)
		)
			return false;
	}

	const pattern = context.createPattern(drawable, 'no-repeat');
	if (!pattern) return false;
	context.save();
	// Software Chromium truncates the alpha of a transformed render pass
	// to a byte. A pure translation instead uses ordinary layer opacity.
	if (
		hasHardImageEdges() &&
		!projection.translate(-projection.m41, -projection.m42, -projection.m43)
			.isIdentity
	) {
		context.globalAlpha = Math.floor(context.globalAlpha * 255) / 255;
	}

	context.translate(left, top);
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
) => !element.hasChildNodes() && isPlainBox(element, style);

// An overflow clip or a second paint still needs an isolated group.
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

export const isWebKit = (agent: string) =>
	/AppleWebKit/.test(agent) && !/Chrome|Chromium|Android/.test(agent);
