import type {ObjectFitResult} from './calculate-object-fit';

export type ImageCropBuffer = {
	current: OffscreenCanvasRenderingContext2D | null;
};

// Chromium samples a clipped CSS image differently from a whole image
// scaled to the same size. Canvas can reuse a downsampled decode even at
// low quality. Copy the visible texels at 1:1 before scaling the crop.
export const drawCroppedImage = (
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
		if (buffer) buffer.canvas.width = 0;
		scratch.current = null;
		const next = new OffscreenCanvas(width, height).getContext('2d');
		if (!next) return false;
		buffer = next;
		scratch.current = buffer;
	}

	// Repaint even when the same element changes src or has transparent pixels.
	buffer.globalCompositeOperation = 'copy';
	buffer.drawImage(image, -left, -top);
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
