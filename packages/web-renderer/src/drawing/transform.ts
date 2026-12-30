export const isTranslation = (m: DOMMatrix) =>
	m.is2D && m.a === 1 && m.d === 1 && m.b === 0 && m.c === 0;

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
	const scaled = new DOMMatrix().scale(scale, scale);
	const offsetMatrix = isTranslation(transform)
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
