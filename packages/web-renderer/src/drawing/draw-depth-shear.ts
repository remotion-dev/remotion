import {isColorTransparent} from './get-background-fill';
import {usesHardImageEdges} from './uses-hard-image-edges';

// A shear along Z changes the raster density of a layer even when it
// leaves the screen-space rectangle unchanged.
export const drawDepthShear = ({
	context,
	splitAcrossPaint,
	matrix,
	rect,
	style,
	scale,
}: {
	splitAcrossPaint: boolean;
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
	// Chrome expands an opaque quad to its raster bounds when it is
	// split across a painted plane. A transparent root alone does not
	// supply that plane, even though traversal still splits its children.
	const opaque = style.backgroundColor.startsWith('rgb(');
	if (opaque && !splitAcrossPaint) return false;
	if (
		(!opaque && !style.backgroundColor.startsWith('rgba(')) ||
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
	if (width <= 0 || height <= 0) return false;
	if (![x, y, width, height].every(Number.isInteger)) return false;

	const density = Math.hypot(1, horizontal ? matrix.m13 : matrix.m23);
	const length = horizontal ? width : height;
	const extent = length * density;
	const pixels = Math.ceil(extent);
	if (pixels > 4096 || pixels === extent) return false;

	// Software Chrome keeps the original opaque bounds and samples the
	// translucent raster at pixel centers without interpolating its edge.
	const hardEdges = usesHardImageEdges();
	if (opaque && hardEdges) return false;
	const projected = pixels / density;
	if (opaque) {
		context.save();
		try {
			context.resetTransform();
			context.fillStyle = style.backgroundColor;
			context.fillRect(
				x,
				y,
				horizontal ? projected : width,
				horizontal ? height : projected,
			);
		} finally {
			context.restore();
		}

		return true;
	}

	// A one-pixel fill can round coverage differently from a full layer.
	// Keep an interior row between the two edges of the constant axis.
	const thickness = Math.min(3, horizontal ? height : width);
	const strip = new OffscreenCanvas(
		horizontal ? pixels : thickness,
		horizontal ? thickness : pixels,
	);
	const ctx = strip.getContext('2d');
	if (!ctx) return false;
	ctx.fillStyle = style.backgroundColor;
	ctx.scale(horizontal ? density : 1, horizontal ? 1 : density);
	ctx.fillRect(
		0,
		0,
		horizontal ? length : thickness,
		horizontal ? thickness : length,
	);

	context.save();
	try {
		context.resetTransform();
		const remainder = projected - length;
		// Canvas can cull an image edge short of the next pixel center.
		// Draw that fractional strip from the last texel in its own pass.
		if (hardEdges) {
			context.imageSmoothingEnabled = false;
		} else if (remainder > 0 && remainder < 0.5) {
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
			// Keep the two passes disjoint even when the canvas retains the edge.
			const bounds = new Path2D();
			bounds.rect(x, y, width, height);
			context.clip(bounds);
		}

		context.drawImage(
			strip,
			x,
			y,
			horizontal ? projected : width,
			horizontal ? height : projected,
		);
	} finally {
		context.restore();
	}

	return true;
};
