import type {ObjectFitResult} from './calculate-object-fit';
import {isColorTransparent} from './get-background-fill';
import {hasHardImageEdges} from './has-hard-image-edges';

export type ProjectedPhoto = {
	image: HTMLImageElement;
	divisor: number | null;
	x: number;
	y: number;
};
type Crop = {
	cached: {
		image: HTMLImageElement;
		src: string;
		left: number;
		top: number;
		clear: () => void;
	} | null;
	current: OffscreenCanvasRenderingContext2D;
};

const maxPixels = 8 * 1024 * 1024;
export const fitsCropBudget = (width: number, height: number) =>
	width >= 1 &&
	height >= 1 &&
	width <= 8192 &&
	height <= 8192 &&
	width * height <= maxPixels;

type Source = HTMLImageElement | HTMLCanvasElement;
export type ImageCropBuffer = Map<Source, Crop>;

export const releaseCrop = (buffers: ImageCropBuffer, image: Source) => {
	const crop = buffers.get(image);
	if (!crop) return;
	crop.cached?.clear();
	crop.current.canvas.width = 0;
	buffers.delete(image);
};

// Keep the most recently painted images within one export-wide budget.
// Also cap the number of DOM nodes retained for very small thumbnails.
const acquireCrop = (
	buffers: ImageCropBuffer,
	image: Source,
	width: number,
	height: number,
) => {
	const existing = buffers.get(image);
	if (existing) {
		const {canvas} = existing.current;
		if (
			canvas.width === width &&
			canvas.height === height &&
			!existing.current.isContextLost()
		) {
			buffers.delete(image);
			buffers.set(image, existing);
			return existing;
		}

		releaseCrop(buffers, image);
	}

	let pixels = width * height;
	for (const {current} of buffers.values())
		pixels += current.canvas.width * current.canvas.height;
	for (const [key, {current}] of buffers) {
		if (pixels <= maxPixels && buffers.size < 8) break;
		pixels -= current.canvas.width * current.canvas.height;
		releaseCrop(buffers, key);
	}

	const context = new OffscreenCanvas(width, height).getContext('2d');
	if (!context) return null;
	const crop: Crop = {current: context, cached: null};
	buffers.set(image, crop);
	return crop;
};

// A rounded clip can force Chromium to rasterize a scaled canvas before
// rotating it. A rectangular clip keeps the direct texture sampling path.
export const drawRoundedCanvas = ({
	ctx,
	canvas,
	fit,
	style,
	buffers,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	canvas: HTMLCanvasElement;
	fit: ObjectFitResult;
	style: CSSStyleDeclaration;
	buffers: ImageCropBuffer;
}) => {
	const {destWidth, destHeight, destX, destY} = fit;
	if (
		destWidth >= canvas.width ||
		destHeight >= canvas.height ||
		style.imageRendering !== 'auto' ||
		!ctx.imageSmoothingEnabled ||
		ctx.imageSmoothingQuality !== 'low' ||
		style.padding !== '0px' ||
		style.borderWidth !== '0px' ||
		ctx.filter !== 'none'
	)
		return false;
	const {a, b, c, d} = ctx.getTransform();
	if (!a || !b || a !== d || b !== -c) return false;
	const length = Math.hypot(a, b);
	const scale = Math.abs(length - 1) < 1e-6 ? 1 : length;
	let x = destX;
	let y = destY;
	let cropWidth = destWidth;
	let cropHeight = destHeight;
	if (style.borderRadius === '0px') {
		const parent = canvas.parentElement;
		if (!parent) return false;
		const outer = getComputedStyle(parent);
		if (outer.padding !== '0px' || outer.borderWidth !== '0px') return false;
		if (outer.borderRadius === '0px') {
			// A positioned wrapper can move the video within the rounded viewport.
			// Anchor the sampling grid at the viewport, preserving the bitmap offset.
			const viewport = parent.parentElement;
			if (
				!viewport ||
				parent.offsetParent !== viewport ||
				(outer.position !== 'absolute' && outer.position !== 'relative') ||
				outer.overflow !== 'visible' ||
				style.transform !== 'none' ||
				style.translate !== 'none' ||
				style.scale !== 'none' ||
				style.rotate !== 'none' ||
				style.offsetPath !== 'none' ||
				outer.transform !== 'none' ||
				outer.translate !== 'none' ||
				outer.scale !== 'none' ||
				outer.rotate !== 'none' ||
				outer.offsetPath !== 'none' ||
				outer.clipPath !== 'none' ||
				outer.maskImage !== 'none' ||
				outer.mixBlendMode !== 'normal' ||
				outer.backdropFilter !== 'none' ||
				outer.opacity !== '1' ||
				outer.filter !== 'none' ||
				parent.currentCSSZoom !== 1 ||
				viewport.scrollTop ||
				viewport.scrollLeft ||
				parseFloat(outer.width) !== destWidth ||
				parseFloat(outer.height) !== destHeight
			)
				return false;
			const box = getComputedStyle(viewport);
			if (
				box.borderRadius === '0px' ||
				(box.overflow !== 'hidden' && box.overflow !== 'clip') ||
				(box.overflow === 'clip' && box.overflowClipMargin !== '0px') ||
				box.padding !== '0px' ||
				box.borderWidth !== '0px'
			)
				return false;
			// With zero border and padding, the used CSS size is the clip size.
			// clientWidth and clientHeight lose fractional pixels before export scaling.
			const viewportWidth = parseFloat(box.width);
			const viewportHeight = parseFloat(box.height);
			if (!Number.isFinite(viewportWidth) || !Number.isFinite(viewportHeight))
				return false;
			// A snapped destination already includes the rounded layout offset.
			// For a fractional destination, subtract the used inset instead.
			const left = parseFloat(outer.left);
			const top = parseFloat(outer.top);
			if (
				!Number.isFinite(left) ||
				!Number.isFinite(top) ||
				outer.marginLeft !== '0px' ||
				outer.marginTop !== '0px' ||
				left > 0 ||
				top > 0 ||
				left + destWidth < viewportWidth ||
				top + destHeight < viewportHeight
			)
				return false;
			if (
				Math.abs(left - parent.offsetLeft) > 0.5 ||
				Math.abs(top - parent.offsetTop) > 0.5
			)
				return false;
			x -= Number.isInteger(destX) ? parent.offsetLeft : left;
			y -= Number.isInteger(destY) ? parent.offsetTop : top;
			cropWidth = viewportWidth;
			cropHeight = viewportHeight;
		} else if (outer.overflow !== 'hidden') return false;
		const child = canvas.getBoundingClientRect();
		const clip = parent.getBoundingClientRect();
		if (
			child.x !== clip.x ||
			child.y !== clip.y ||
			child.width !== clip.width ||
			child.height !== clip.height
		)
			return false;
	}

	const width = cropWidth * scale;
	const height = cropHeight * scale;
	const w = Math.ceil(width);
	const h = Math.ceil(height);
	if (!fitsCropBudget(w, h)) return false;
	if (typeof ctx.isContextLost !== 'function') return false;
	const layer = acquireCrop(buffers, canvas, w, h)?.current;
	if (!layer) return false;
	// Only reuse the backing allocation. A canvas can change every frame.
	layer.clearRect(0, 0, w, h);
	// Keep the full fitted bitmap on its original sampling grid. Clipping the
	// source first changes the texture coordinates when rotating a cover crop.
	layer.drawImage(
		canvas,
		(fit.bitmap.x - x) * scale,
		(fit.bitmap.y - y) * scale,
		fit.bitmap.width * scale,
		fit.bitmap.height * scale,
	);
	ctx.drawImage(layer.canvas, x, y, w / scale, h / scale);
	return true;
};

// Chromium samples a clipped CSS image differently from a whole image
// scaled to the same size. Canvas can reuse a downsampled decode even at
// low quality. Copy the visible texels at 1:1 before scaling the crop.
export const drawCroppedImage = async ({
	projected,
	ctx,
	image,
	fit,
	buffers,
	snapped,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	image: HTMLImageElement;
	fit: ObjectFitResult;
	buffers: ImageCropBuffer;
	projected: ProjectedPhoto | null;
	snapped: boolean;
}) => {
	const {
		sourceX,
		sourceY,
		sourceWidth,
		sourceHeight,
		destX,
		destY,
		destWidth,
		destHeight,
	} = fit;
	// Bilinear filtering can bleed adjacent pixels across a magnified crop.
	// At whole texel boundaries, isolate just the crop so the edge clamps.
	const {a, b, c, d} = ctx.getTransform();
	const magnified =
		b === 0 &&
		c === 0 &&
		a * destWidth > sourceWidth &&
		d * destHeight > sourceHeight &&
		[sourceX, sourceY, sourceWidth, sourceHeight].every(Number.isInteger);
	if (!snapped && !magnified) return false;

	// Keep the source between frames when panning only changes the crop.
	const full =
		!magnified &&
		(image.naturalWidth + 1) * image.naturalHeight <=
			Math.min(maxPixels, 2 * sourceWidth * sourceHeight) &&
		image.naturalWidth < 8192 &&
		image.naturalHeight <= 8192;
	const left = full ? 0 : Math.floor(sourceX);
	const top = full ? 0 : Math.floor(sourceY);
	const width = full
		? image.naturalWidth
		: Math.ceil(sourceX + sourceWidth) - left;
	const height = full
		? image.naturalHeight
		: Math.ceil(sourceY + sourceHeight) - top;
	if (!fitsCropBudget(width, height)) return false;
	// Older Chromium 2D contexts cannot validate a cached surface after a loss.
	if (typeof ctx.isContextLost !== 'function') return false;
	const scratch = acquireCrop(buffers, image, width, height);
	if (!scratch) return false;
	const buffer = scratch.current;
	const src = image.currentSrc;
	const {cached} = scratch;
	if (
		!cached ||
		cached.image !== image ||
		cached.src !== src ||
		cached.left !== left ||
		cached.top !== top ||
		!image.complete ||
		buffer.isContextLost()
	) {
		cached?.clear();

		buffer.globalCompositeOperation = 'copy';
		// Drawing the original image at full resolution can change how Chromium
		// samples the next uncropped frame. Isolate the visible source pixels.
		let bitmap: ImageBitmap;
		try {
			// A full-size bitmap can alias Chromium’s original image. Request one
			// transparent column beyond the right edge to force an isolated copy.
			// The scratch canvas clips that column before sampling.
			bitmap = await createImageBitmap(
				image,
				left,
				top,
				full ? width + 1 : width,
				height,
			);
		} catch {
			return false;
		}

		try {
			if (
				buffers.get(image) !== scratch ||
				buffer.isContextLost() ||
				image.currentSrc !== src
			)
				return false;
			buffer.drawImage(bitmap, 0, 0);
			if (
				src &&
				image.complete &&
				image.currentSrc === src &&
				!buffer.isContextLost()
			) {
				const clear = () => {
					image.removeEventListener('load', clear);
					image.removeEventListener('error', clear);
					buffer.canvas.removeEventListener('contextrestored', clear);
					scratch.cached = null;
				};

				// The same URL can be reloaded with different bytes.
				image.addEventListener('load', clear);
				image.addEventListener('error', clear);
				// Restoration clears the surface even when no frame saw the loss.
				buffer.canvas.addEventListener('contextrestored', clear);
				scratch.cached = {image, src, left, top, clear};
			}
		} finally {
			bitmap.close();
		}
	}

	// Snap the crop origin to its own texture grid. Sampling the rounded
	// CSS height at the width-derived density can reintroduce fine stripes.
	if (projected?.divisor && a === d && a > 1 && b === 0 && c === 0) {
		const {divisor} = projected;
		const w = sourceWidth / divisor;
		const h = sourceHeight / divisor;
		const {e, f} = ctx.getTransform();
		const x = Math.round(a * destX + e);
		const y = Math.round(d * destY + f);
		const pattern = ctx.createPattern(buffer.canvas, 'no-repeat');
		if (
			pattern &&
			Math.abs(w - a * destWidth) <= 2 &&
			Math.abs(h - d * destHeight) <= 2
		) {
			pattern.setTransform(
				new DOMMatrix()
					.translate(x, y)
					.scale(1 / divisor)
					.translate(left - sourceX, top - sourceY),
			);
			ctx.save();
			try {
				ctx.resetTransform();
				ctx.fillStyle = pattern;
				ctx.fillRect(x, y, w, h);
			} finally {
				ctx.restore();
			}

			projected.x = w / (destWidth * a);
			projected.y = h / (destHeight * d);
			return true;
		}
	}

	// Reduce by whole powers of two from the visible crop origin before
	// the final bilinear sample. A single pass aliases fine stripes on a
	// perspective card. The last texel may only be partially visible.
	if (projected && a === 1 && d === 1 && b === 0 && c === 0) {
		const ratio = Math.min(sourceWidth / destWidth, sourceHeight / destHeight);
		const divisor = 2 ** Math.floor(Math.log2(ratio));
		const w = sourceWidth / divisor;
		const h = sourceHeight / divisor;
		// Skip a redundant pass at an exact power of two. The transient
		// surface is at most a quarter of the source area.
		if (
			divisor > 1 &&
			(w !== destWidth || h !== destHeight) &&
			fitsCropBudget(Math.ceil(w), Math.ceil(h))
		) {
			const reduced = new OffscreenCanvas(Math.ceil(w), Math.ceil(h));
			try {
				const target = reduced.getContext('2d');
				if (target) {
					target.drawImage(
						buffer.canvas,
						sourceX - left,
						sourceY - top,
						sourceWidth,
						sourceHeight,
						0,
						0,
						w,
						h,
					);
					ctx.drawImage(
						reduced,
						0,
						0,
						w,
						h,
						destX,
						destY,
						destWidth,
						destHeight,
					);
					return true;
				}
			} finally {
				reduced.width = 0;
			}
		}
	}

	ctx.drawImage(
		buffer.canvas,
		sourceX - left,
		sourceY - top,
		sourceWidth,
		sourceHeight,
		destX,
		destY,
		destWidth,
		destHeight,
	);
	return true;
};

// A cropped drawImage can snap fractional edges to whole pixels. Paint the
// same bitmap through a rectangle to preserve partial pixel coverage.
// Clamp the outer samples with a one-layout-pixel gutter at 2x resolution.
const drawZoomEdges = (
	ctx: OffscreenCanvasRenderingContext2D,
	canvas: HTMLCanvasElement,
	fit: ObjectFitResult,
	buffers: ImageCropBuffer,
) => {
	const width = fit.destWidth * 2;
	const height = fit.destHeight * 2;
	if (
		!Number.isInteger(width) ||
		!Number.isInteger(height) ||
		!fitsCropBudget(width + 4, height + 4)
	)
		return false;
	const layer = acquireCrop(buffers, canvas, width + 4, height + 4)?.current;
	if (!layer) return false;
	layer.clearRect(0, 0, width + 4, height + 4);
	layer.save();
	try {
		const clip = new Path2D();
		clip.rect(2, 2, width, height);
		layer.clip(clip);
		layer.drawImage(
			canvas,
			(fit.bitmap.x - fit.destX) * 2 + 2,
			(fit.bitmap.y - fit.destY) * 2 + 2,
			fit.bitmap.width * 2,
			fit.bitmap.height * 2,
		);
	} finally {
		layer.restore();
	}

	// Copy the sides first so the top and bottom include the corners.
	layer.drawImage(layer.canvas, 2, 2, 1, height, 0, 2, 2, height);
	layer.drawImage(
		layer.canvas,
		width + 1,
		2,
		1,
		height,
		width + 2,
		2,
		2,
		height,
	);
	layer.drawImage(layer.canvas, 0, 2, width + 4, 1, 0, 0, width + 4, 2);
	layer.drawImage(
		layer.canvas,
		0,
		height + 1,
		width + 4,
		1,
		0,
		height + 2,
		width + 4,
		2,
	);
	const pattern = ctx.createPattern(layer.canvas, 'no-repeat');
	if (!pattern) return false;
	ctx.save();
	try {
		ctx.translate(fit.destX - 1, fit.destY - 1);
		ctx.scale(0.5, 0.5);
		ctx.fillStyle = pattern;
		ctx.fillRect(2, 2, width, height);
	} finally {
		ctx.restore();
	}

	return true;
};

// With a painted parent, Chromium can rasterize a zoomed canvas at twice
// its layout size before compositing. Keep the full fitted bitmap on this
// grid so that a cover crop doesn't change the sampling phase.
export const drawPaintedZoom = (
	ctx: OffscreenCanvasRenderingContext2D,
	canvas: HTMLCanvasElement,
	fit: ObjectFitResult,
	buffers: ImageCropBuffer,
) => {
	const {a, b, c, d, e, f} = ctx.getTransform();
	const parent = canvas.parentElement;
	if (
		!parent ||
		a <= 1 ||
		a >= 2 ||
		a !== d ||
		b !== 0 ||
		c !== 0 ||
		!ctx.imageSmoothingEnabled ||
		ctx.imageSmoothingQuality !== 'low' ||
		ctx.filter !== 'none' ||
		typeof ctx.isContextLost !== 'function'
	)
		return false;

	// Software Chromium samples the fitted bitmap directly. A pattern would
	// blend the outer pixels, and the 2x layer changes interior samples.
	if (hasHardImageEdges()) return false;

	const style = getComputedStyle(parent);
	if (isColorTransparent(style.backgroundColor)) return false;
	const x = Math.fround(a * fit.destX + e);
	const y = Math.fround(d * fit.destY + f);
	const edges = [x, y, x + a * fit.destWidth, y + d * fit.destHeight];
	// Keep the direct texture lookup on the half-pixel grid and when
	// the parent paints an additional border or padding around the bitmap.
	if (
		style.padding === '0px' &&
		style.borderWidth === '0px' &&
		edges.some((edge) => !Number.isInteger(edge * 2)) &&
		drawZoomEdges(ctx, canvas, fit, buffers)
	)
		return true;

	const width = Math.round(fit.bitmap.width * 2);
	const height = Math.round(fit.bitmap.height * 2);
	if (!fitsCropBudget(width, height)) return false;
	const layer = acquireCrop(buffers, canvas, width, height)?.current;
	if (!layer) return false;
	layer.clearRect(0, 0, width, height);
	layer.drawImage(canvas, 0, 0, width, height);
	const sx = width / canvas.width;
	const sy = height / canvas.height;
	ctx.drawImage(
		layer.canvas,
		fit.sourceX * sx,
		fit.sourceY * sy,
		fit.sourceWidth * sx,
		fit.sourceHeight * sy,
		fit.destX,
		fit.destY,
		fit.destWidth,
		fit.destHeight,
	);
	return true;
};
