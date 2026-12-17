import type {ObjectFitResult} from './calculate-object-fit';

export type ImageCropBuffer = {
	cached?: {
		image: HTMLImageElement;
		src: string;
		left: number;
		top: number;
		clear: () => void;
	};
	current: OffscreenCanvasRenderingContext2D | null;
};

// Chromium samples a clipped CSS image differently from a whole image
// scaled to the same size. Canvas can reuse a downsampled decode even at
// low quality. Copy the visible texels at 1:1 before scaling the crop.
export const drawCroppedImage = async (
	ctx: OffscreenCanvasRenderingContext2D,
	image: HTMLImageElement,
	fit: ObjectFitResult,
	scratch: ImageCropBuffer,
) => {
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
	const left = Math.floor(sourceX);
	const top = Math.floor(sourceY);
	const width = Math.ceil(sourceX + sourceWidth) - left;
	const height = Math.ceil(sourceY + sourceHeight) - top;
	// Bound scratch storage to 32 MiB per export.
	if (
		width < 1 ||
		height < 1 ||
		width > 8192 ||
		height > 8192 ||
		width * height > 8 * 1024 * 1024
	)
		return false;
	let buffer = scratch.current;
	if (
		!buffer ||
		buffer.canvas.width !== width ||
		buffer.canvas.height !== height
	) {
		scratch.cached?.clear();
		if (buffer) buffer.canvas.width = 0;
		scratch.current = null;
		const next = new OffscreenCanvas(width, height).getContext('2d');
		if (!next) return false;
		buffer = next;
		scratch.current = buffer;
	}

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
			bitmap = await createImageBitmap(image, left, top, width, height);
		} catch {
			return false;
		}

		try {
			if (buffer.isContextLost() || image.currentSrc !== src) return false;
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
					scratch.cached = undefined;
				};

				// The same URL can be reloaded with different bytes.
				image.addEventListener('load', clear);
				image.addEventListener('error', clear);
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
