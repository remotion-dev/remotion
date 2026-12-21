import type {ObjectFitResult} from './calculate-object-fit';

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

// Chromium samples a clipped CSS image differently from a whole image
// scaled to the same size. Canvas can reuse a downsampled decode even at
// low quality. Copy the visible texels at 1:1 before scaling the crop.
export const drawCroppedImage = async ({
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

// With a painted parent, Chromium can rasterize a zoomed canvas at twice
// its layout size before compositing. Keep the full fitted bitmap on this
// grid so that a cover crop doesn't change the sampling phase.
export const drawPaintedZoom = (
	ctx: OffscreenCanvasRenderingContext2D,
	canvas: HTMLCanvasElement,
	fit: ObjectFitResult,
	buffers: ImageCropBuffer,
) => {
	const {a, b, c, d} = ctx.getTransform();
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
		typeof ctx.isContextLost !== 'function' ||
		getComputedStyle(parent).backgroundColor === 'rgba(0, 0, 0, 0)'
	)
		return false;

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
