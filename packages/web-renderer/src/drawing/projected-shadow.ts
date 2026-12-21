import {MAX_LAYER_SIZE} from './get-precomposed-layer-geometry';
import {transformDOMRect} from './transform-rect-with-matrix';

// The foreground is painted before the filter pass. Chromium selects
// its integer raster scale from a projected unit square at the layer origin.
export const shadowSourceScale = ({
	matrix,
	dimensions,
	layerRect,
	scale,
}: {
	matrix: DOMMatrix;
	dimensions: DOMRect;
	layerRect: DOMRect;
	scale: number;
}) => {
	const unit = transformDOMRect({
		matrix,
		rect: new DOMRect(dimensions.left, dimensions.top, 1, 1),
	});
	const ideal = Math.round(Math.max(unit.width, unit.height) * scale);
	const limit = Math.floor(
		MAX_LAYER_SIZE / Math.max(layerRect.width, layerRect.height),
	);
	return Number.isFinite(ideal) ? Math.max(1, Math.min(ideal, limit)) : scale;
};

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

type Viewport = {width: number; height: number};

// A single GPU tile can bypass the render surface. With several tiles,
// Chromium composites them at unit density before filtering the plane.
// Model the default GPU tiles (cc/layers/tile_size_calculator.cc), including
// the two border texels and the 32-pixel allocation alignment.
export const usesShadowSurface = ({
	viewport,
	width,
	height,
}: {
	viewport: Viewport | null;
	width: number;
	height: number;
}) => {
	if (!viewport) return true;
	const rows =
		width <= viewport.width / 4 ? 1 : width <= viewport.width / 2 ? 2 : 4;
	const extent = (size: number) => Math.ceil((size + 2) / 32) * 32;
	return (
		width > extent(viewport.width) || height > extent(viewport.height / rows)
	);
};

export const projectedShadow = ({
	matrix,
	input,
	dimensions,
	layerRect,
	layerScale,
	scale,
	canvas,
	viewport,
}: {
	matrix: DOMMatrix;
	input: DOMRect;
	dimensions: DOMRect;
	layerRect: DOMRect;
	layerScale: number;
	scale: number;
	canvas: OffscreenCanvas;
	viewport: Viewport | null;
}) => {
	const zoom = projectedShadowScale(matrix, input);
	if (!zoom) return null;
	const density = usesShadowSurface({
		viewport,
		width: dimensions.width * layerScale,
		height: dimensions.height * layerScale,
	})
		? 1
		: scale * zoom;
	const factor = density / layerScale;
	if (
		factor === 1 ||
		Math.max(canvas.width, canvas.height) * factor + 1 > MAX_LAYER_SIZE
	)
		return null;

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
