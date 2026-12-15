import {parseBoxShadow} from './draw-box-shadow';

const images = new WeakMap<
	Element,
	{markup: string; image: HTMLImageElement}
>();

// Preserve Chromium's CSS blur kernel and corner coverage by painting the
// background, inset and outer shadows in one isolated image. Only carry
// computed paint properties, never the original subtree or resource URLs.
export const prepareShadowBox = async ({
	ctx,
	element,
	style,
	dimensions,
	totalMatrix,
	parentRect,
	opacity,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	element: Element;
	style: CSSStyleDeclaration;
	dimensions: DOMRect;
	totalMatrix: DOMMatrix;
	parentRect: DOMRect;
	opacity: number;
}) => {
	const {width, height} = dimensions;
	const left = dimensions.left + totalMatrix.e - parentRect.x;
	const top = dimensions.top + totalMatrix.f - parentRect.y;
	if (
		!(
			element instanceof HTMLDivElement || element instanceof HTMLSpanElement
		) ||
		element.hasChildNodes() ||
		width <= 0 ||
		height <= 0 ||
		![width, height, left, top].every(Number.isInteger) ||
		style.backgroundClip !== 'border-box' ||
		style.backgroundImage !== 'none' ||
		style.borderWidth !== '0px' ||
		style.outlineStyle !== 'none' ||
		style.clipPath !== 'none' ||
		style.filter !== 'none' ||
		style.backdropFilter !== 'none' ||
		!/Chrome\/|Chromium\//.test(
			element.ownerDocument.defaultView?.navigator.userAgent ?? '',
		) ||
		!ctx.getTransform().isIdentity ||
		ctx.globalAlpha !== 1
	)
		return null;
	let x = 0;
	let y = 0;
	let right = 0;
	let bottom = 0;
	for (const shadow of parseBoxShadow(style.boxShadow)) {
		if (shadow.inset) continue;
		const extent = 2 * shadow.blurRadius + Math.max(0, shadow.spreadRadius);
		x = Math.max(x, Math.ceil(extent - shadow.offsetX));
		y = Math.max(y, Math.ceil(extent - shadow.offsetY));
		right = Math.max(right, Math.ceil(extent + shadow.offsetX));
		bottom = Math.max(bottom, Math.ceil(extent + shadow.offsetY));
	}

	const w = width + x + right;
	const h = height + y + bottom;
	if (w > 4096 || h > 4096) return null;
	const box = document.createElement('div');
	Object.assign(box.style, {
		position: 'absolute',
		left: x + 'px',
		top: y + 'px',
		width: width + 'px',
		height: height + 'px',
		backgroundColor: style.backgroundColor,
		borderRadius: style.borderRadius,
		boxShadow: style.boxShadow,
		opacity: String(opacity),
	});
	box.style.setProperty('corner-shape', style.getPropertyValue('corner-shape'));
	const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="${w}" height="${h}">${new XMLSerializer().serializeToString(box)}</foreignObject></svg>`;
	const prev = images.get(element);
	let image = prev?.image;
	if (!image || prev?.markup !== markup) {
		image = new Image();
		image.src = 'data:image/svg+xml,' + encodeURIComponent(markup);
		try {
			await image.decode();
		} catch {
			return null;
		}

		images.set(element, {markup, image});
	}

	return () => ctx.drawImage(image, left - x, top - y);
};
