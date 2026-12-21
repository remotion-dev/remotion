// Chromium samples a perspective drop-shadow's foreground on an intermediate
// grid. Its linear density is the square root of the local projected area
// scale at the center of the filter input, before adding the shadow outsets.
export const projectedShadowScale = (matrix: DOMMatrix, input: DOMRect) => {
	if (!matrix.m14 && !matrix.m24) return null;
	const point = matrix.transformPoint({
		x: input.left + input.width / 2,
		y: input.top + input.height / 2,
	});
	if (point.w <= 0) return null;

	// Differentiate (x/w, y/w) with respect to the two local axes.
	const x = point.x / point.w;
	const y = point.y / point.w;
	const area =
		(matrix.a - x * matrix.m14) * (matrix.d - y * matrix.m24) -
		(matrix.b - y * matrix.m14) * (matrix.c - x * matrix.m24);
	return Math.sqrt(Math.abs(area)) / point.w;
};

export const projectedShadow = ({
	matrix,
	input,
	dimensions,
	layerRect,
	layerScale,
	scale,
	canvas,
}: {
	matrix: DOMMatrix;
	input: DOMRect;
	dimensions: DOMRect;
	layerRect: DOMRect;
	layerScale: number;
	scale: number;
	canvas: OffscreenCanvas;
}) => {
	const zoom = projectedShadowScale(matrix, input);
	if (!zoom) return null;
	const density = scale * zoom;
	const factor = density / layerScale;
	if (factor >= 1) return null;

	// Anchor the sample grid to the element, independent of shadow padding.
	const x = (layerRect.left - dimensions.left) * density;
	const y = (layerRect.top - dimensions.top) * density;
	const dx = x - Math.floor(x);
	const dy = y - Math.floor(y);
	const surface = new OffscreenCanvas(
		Math.ceil(dx + canvas.width * factor),
		Math.ceil(dy + canvas.height * factor),
	);
	const ctx = surface.getContext('2d');
	if (!ctx) return null;
	ctx.setTransform(factor, 0, 0, factor, dx, dy);
	ctx.drawImage(canvas, 0, 0);
	return {
		canvas: surface,
		rect: new DOMRect(
			dimensions.left + Math.floor(x) / density,
			dimensions.top + Math.floor(y) / density,
			surface.width / density,
			surface.height / density,
		),
		[Symbol.dispose]: () => {
			surface.width = 0;
			surface.height = 0;
		},
	};
};
