import {parseBorderRadius} from './border-radius';
import {
	calculateObjectFit,
	getIntrinsicSize,
	isSvgImage,
	getVisibleOverflow,
	parseObjectFit,
} from './calculate-object-fit';
import {
	fitsCropBudget,
	getImageReduction,
	getImageSurface,
	type ImageCropBuffer,
} from './draw-cropped-image';
import {isColorTransparent} from './get-background-fill';
import {isHiddenInComposition} from './is-hidden-in-composition';

// A plane can sample a bitmap directly if that is its only paint. Walk
// through layout-only containers, regardless of their tag or nesting depth.
// Any other paint, effect or smaller clip needs the composed layer.
export const getProjectedBitmap = async ({
	buffers,
	host,
	parent,
	dimensions: {width, height},
	visibility,
	projectedScale,
}: {
	buffers: ImageCropBuffer;
	host: Element;
	parent: CSSStyleDeclaration;
	dimensions: DOMRect;
	visibility: WeakMap<Element, string>;
	projectedScale: number;
}) => {
	if (!(host instanceof HTMLElement) || width <= 0 || height <= 0) return null;
	const box = host.getBoundingClientRect();
	const pending = [host];
	let drawable: HTMLImageElement | HTMLCanvasElement | null = null;
	while (pending.length) {
		const node = pending.pop()!;
		const style = node === host ? parent : getComputedStyle(node);
		if (style.display === 'none' || style.opacity === '0') continue;
		if (
			node.shadowRoot ||
			style.contentVisibility === 'hidden' ||
			style.opacity !== '1' ||
			(node !== host &&
				(style.transform !== 'none' ||
					style.translate !== 'none' ||
					style.rotate !== 'none' ||
					style.scale !== 'none' ||
					style.offsetPath !== 'none')) ||
			style.mixBlendMode !== 'normal' ||
			style.filter !== 'none' ||
			style.backdropFilter !== 'none' ||
			style.borderWidth !== '0px' ||
			style.borderRadius !== '0px' ||
			style.boxShadow !== 'none' ||
			style.outlineStyle !== 'none' ||
			style.backgroundImage !== 'none' ||
			(!isColorTransparent(style.backgroundColor) &&
				(node !== host || !style.backgroundColor.startsWith('rgb('))) ||
			style.maskImage !== 'none' ||
			style.clipPath !== 'none' ||
			style.clip !== 'auto' ||
			(node.currentCSSZoom ?? 1) !== 1
		)
			return null;
		const bitmap =
			node instanceof HTMLImageElement || node instanceof HTMLCanvasElement;
		if (
			bitmap ||
			style.overflowX !== 'visible' ||
			style.overflowY !== 'visible'
		) {
			const child = node === host ? box : node.getBoundingClientRect();
			if (
				style.padding !== '0px' ||
				child.width !== box.width ||
				child.height !== box.height ||
				child.x !== box.x ||
				child.y !== box.y
			)
				return null;
		}

		if (bitmap) {
			if (
				drawable ||
				style.imageRendering !== 'auto' ||
				(visibility.has(node)
					? visibility.get(node) !== 'visible'
					: isHiddenInComposition(node, host, style))
			)
				return null;
			drawable = node;
			continue;
		}

		for (const child of node.childNodes) {
			if (child.nodeType === Node.COMMENT_NODE) continue;
			if (!(child instanceof HTMLElement)) return null;
			pending.push(child);
		}
	}

	if (
		!drawable ||
		(drawable instanceof HTMLImageElement &&
			(!drawable.complete ||
				drawable.srcset ||
				drawable.currentSrc !== drawable.src ||
				isSvgImage(drawable)))
	)
		return null;
	const intrinsicSize = getIntrinsicSize(drawable);
	if (!fitsCropBudget(intrinsicSize.width, intrinsicSize.height)) return null;
	const bitmapStyle = drawable === host ? parent : getComputedStyle(drawable);

	// Keep the fitted bitmap's origin and scale. The visible rectangle can
	// start between source texels, even with integer CSS dimensions.
	const fit = calculateObjectFit({
		containerSize: new DOMRect(0, 0, width, height),
		intrinsicSize,
		zoom: 1,
		objectFit: parseObjectFit(bitmapStyle.objectFit),
		objectPosition: bitmapStyle.objectPosition,
		snapOrigin: {left: 0, top: 0},
		quantizePosition: drawable instanceof HTMLImageElement,
		contentOffset: null,
		visibleOverflow: getVisibleOverflow(bitmapStyle, navigator.userAgent),
	});
	// Use the regular layer for overflow or a background visible in
	// letterboxing. A 1:1 canvas is already on the layout grid.
	if (
		fit.destWidth <= 0 ||
		fit.destHeight <= 0 ||
		fit.destX < 0 ||
		fit.destY < 0 ||
		fit.destX + fit.destWidth > width ||
		fit.destY + fit.destHeight > height ||
		(drawable instanceof HTMLCanvasElement &&
			(bitmapStyle.objectFit !== 'none' || fit.pixelAligned) &&
			fit.bitmap.width === intrinsicSize.width &&
			fit.bitmap.height === intrinsicSize.height) ||
		(!isColorTransparent(parent.backgroundColor) &&
			(fit.destWidth !== width || fit.destHeight !== height))
	)
		return null;
	const source = new DOMRect(
		fit.sourceX,
		fit.sourceY,
		fit.sourceWidth,
		fit.sourceHeight,
	);
	// Keep a heavily minified photo on its own sampling grid. Reduce
	// the source once and map the same crop onto that texture.
	if (drawable instanceof HTMLImageElement) {
		const {width: w, height: h} = intrinsicSize;
		const reduction = getImageReduction(
			w,
			h,
			fit.bitmap.width * projectedScale,
			fit.bitmap.height * projectedScale,
		);
		if (reduction > 1) {
			const reduced = await getImageSurface({
				image: drawable,
				buffers,
				left: 0,
				top: 0,
				width: w,
				height: h,
				full: true,
				reduction,
				inset: 0,
			});
			if (!reduced) return null;
			const ratioX = reduced.width / w;
			const ratioY = reduced.height / h;
			return {
				drawable: reduced,
				intrinsicSize: {width: reduced.width, height: reduced.height},
				bitmap: fit.bitmap,
				source: new DOMRect(
					source.x * ratioX,
					source.y * ratioY,
					source.width * ratioX,
					source.height * ratioY,
				),
			};
		}
	}

	return {drawable, intrinsicSize, bitmap: fit.bitmap, source};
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
