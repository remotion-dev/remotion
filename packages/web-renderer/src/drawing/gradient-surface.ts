export const fitsGradientSurface = (width: number, height: number) =>
	width > 0 &&
	height > 0 &&
	width <= 8192 &&
	height <= 8192 &&
	width * height <= 16777216;
