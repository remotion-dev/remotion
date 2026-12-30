import type {PaintBox} from '../display-list';

export type PlaneOrientation = {context: Element; matrix: DOMMatrix};

// Compositing resets the local transform. Backface visibility follows the
// accumulated orientation up to the nearest CSS flattening boundary.
export const getFaceMatrix = (
	box: PaintBox | null,
	matrix: DOMMatrix,
	outer: PlaneOrientation | null,
) => {
	if (
		!outer ||
		!box ||
		(outer.context !== box.transform.context3d && outer.context !== box.node)
	)
		return matrix;
	return outer.matrix.multiply(matrix);
};

export const isTranslation = (m: DOMMatrix) =>
	m.is2D && m.a === 1 && m.d === 1 && m.b === 0 && m.c === 0;

// Only a positive uniform scale and translation can map a rectangular
// sample and a circular blur kernel with a single raster scale.
export const isUniformScaleAndTranslation = (m: DOMMatrix) =>
	m.is2D && m.a > 0 && m.a === m.d && m.b === 0 && m.c === 0;

export const setTransform = ({
	ctx,
	transform,
	parentRect,
	scale,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	transform: DOMMatrix;
	parentRect: DOMRect;
	scale: number;
}) => {
	// Translation commutes with the parent offset. Adding and subtracting a
	// fractional cutout origin can otherwise move a glyph across a subpixel boundary.
	const translation = isTranslation(transform);
	const scaled = new DOMMatrix().scale(scale, scale);
	const offsetMatrix = translation
		? scaled.multiply(transform)
		: scaled
				.translate(-parentRect.x, -parentRect.y)
				.multiply(transform)
				.translate(parentRect.x, parentRect.y);

	ctx.setTransform(offsetMatrix);

	return () => {
		ctx.setTransform(new DOMMatrix());
	};
};
