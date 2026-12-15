import {isColorTransparent} from './get-background-fill';

// A shear along Z changes the raster density of a layer even when it
// leaves the screen-space rectangle unchanged.
export const drawDepthShear = ({
	context,
	matrix,
	rect,
	style,
	scale,
}: {
	context: OffscreenCanvasRenderingContext2D;
	matrix: DOMMatrix;
	rect: DOMRect;
	style: CSSStyleDeclaration;
	scale: number;
}) => {
	const horizontal = matrix.m13 !== 0;
	if (
		(matrix.m13 === 0 && matrix.m23 === 0) ||
		(matrix.m13 !== 0 && matrix.m23 !== 0) ||
		matrix.a !== 1 ||
		matrix.d !== 1 ||
		matrix.b !== 0 ||
		matrix.c !== 0 ||
		matrix.m14 !== 0 ||
		matrix.m24 !== 0 ||
		matrix.m44 !== 1
	)
		return false;
	if (
		!style.backgroundColor.startsWith('rgba(') ||
		isColorTransparent(style.backgroundColor) ||
		style.backgroundImage !== 'none' ||
		style.backgroundClip !== 'border-box' ||
		style.borderWidth !== '0px' ||
		style.borderRadius !== '0px' ||
		style.outlineStyle !== 'none' ||
		style.boxShadow !== 'none' ||
		style.clipPath !== 'none' ||
		style.filter !== 'none' ||
		style.display === 'contents'
	)
		return false;

	const x = (rect.x + matrix.e) * scale;
	const y = (rect.y + matrix.f) * scale;
	const width = rect.width * scale;
	const height = rect.height * scale;
	if (![x, y, width, height].every(Number.isInteger)) return false;

	const density = Math.hypot(1, horizontal ? matrix.m13 : matrix.m23);
	const length = horizontal ? width : height;
	const extent = length * density;
	const pixels = Math.ceil(extent);
	if (pixels > 4096 || pixels === extent) return false;

	// The color is constant along the other axis, so one strip suffices.
	const strip = new OffscreenCanvas(
		horizontal ? pixels : 1,
		horizontal ? 1 : pixels,
	);
	const ctx = strip.getContext('2d');
	if (!ctx) return false;
	ctx.fillStyle = style.backgroundColor;
	ctx.scale(horizontal ? density : 1, horizontal ? 1 : density);
	ctx.fillRect(0, 0, horizontal ? length : 1, horizontal ? 1 : length);
	const projected = pixels / density;
	context.save();
	try {
		context.resetTransform();
		context.drawImage(
			strip,
			x,
			y,
			horizontal ? projected : width,
			horizontal ? height : projected,
		);
		// Canvas can cull an image edge short of the next pixel center.
		// Draw that fractional strip from the last texel in its own pass.
		const remainder = projected - length;
		if (remainder > 0 && remainder < 0.5) {
			context.drawImage(
				strip,
				horizontal ? pixels - 1 : 0,
				horizontal ? 0 : pixels - 1,
				1,
				1,
				horizontal ? x + width : x,
				horizontal ? y : y + height,
				horizontal ? remainder : width,
				horizontal ? height : remainder,
			);
		}
	} finally {
		context.restore();
	}

	return true;
};
