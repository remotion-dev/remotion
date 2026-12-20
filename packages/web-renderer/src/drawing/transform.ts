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
	const translation =
		transform.is2D &&
		transform.a === 1 &&
		transform.b === 0 &&
		transform.c === 0 &&
		transform.d === 1;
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
