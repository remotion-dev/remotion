import {parseFilterOutsets} from './filter-outsets';
import {visibleSource} from './get-pretransform-rect';
import {transformDOMRect} from './transform-rect-with-matrix';

export const MAX_LAYER_SIZE = 4096;

export const getFrontFacingZoom = (totalMatrix: DOMMatrix) =>
	totalMatrix.m14 === 0 &&
	totalMatrix.m24 === 0 &&
	totalMatrix.m44 > 0 &&
	totalMatrix.b === 0 &&
	totalMatrix.c === 0 &&
	totalMatrix.a === totalMatrix.d &&
	totalMatrix.a > totalMatrix.m44
		? totalMatrix.a / totalMatrix.m44
		: null;

export const getPrecomposedLayerGeometry = ({
	precomposeRect,
	dimensions,
	totalMatrix,
	parentRect,
	scale,
	is3DPrecomposition,
	directProjection,
	alignBackdrop,
	gradientDepth,
	preserveGradientDensity,
	perspectiveShadow,
}: {
	precomposeRect: DOMRect;
	dimensions: DOMRect;
	totalMatrix: DOMMatrix;
	parentRect: DOMRect;
	scale: number;
	is3DPrecomposition: boolean;
	directProjection: boolean;
	alignBackdrop: boolean;
	perspectiveShadow: boolean;
	gradientDepth: number | null;
	preserveGradientDensity: boolean | null;
}) => {
	if (is3DPrecomposition) {
		// Browsers rasterize a plane at the size it is projected to.
		const {left, top, right, bottom, width, height} = precomposeRect;
		const corners = [
			[left, top],
			[right, top],
			[right, bottom],
			[left, bottom],
		].map(([x, y]) => totalMatrix.transformPoint({x, y}));
		if (
			perspectiveShadow &&
			(totalMatrix.m14 || totalMatrix.m24) &&
			corners.every((c) => c.w > 0)
		) {
			const {a, b, c, d, e, f, m14, m24, m44} = totalMatrix;
			// The local area scale of a homography is |det(H) / w³|. Skia
			// samples filters at an isotropic scale around the content center.
			// The shadow extent affects allocation but must not move that center.
			const det =
				a * (d * m44 - f * m24) -
				c * (b * m44 - f * m14) +
				e * (b * m24 - d * m14);
			const w =
				m14 * (dimensions.left + dimensions.width / 2) +
				m24 * (dimensions.top + dimensions.height / 2) +
				m44;
			const density = scale * Math.sqrt(Math.abs(det) / (w * w * w));
			// Align the source to texels and leave a transparent border for
			// bilinear sampling on both sides of the projected shadow.
			const x = Math.floor((left - dimensions.left) * density) - 1;
			const y = Math.floor((top - dimensions.top) * density) - 1;
			const textureWidth =
				Math.ceil((right - dimensions.left) * density) - x + 1;
			const textureHeight =
				Math.ceil((bottom - dimensions.top) * density) - y + 1;
			// Keep the original geometry when even the extra sampling border
			// would cross the camera plane.
			const minW = Math.min(...corners.map((corner) => corner.w));
			if (
				minW * density > 2 * (Math.abs(m14) + Math.abs(m24)) &&
				density > 0 &&
				Number.isFinite(density) &&
				Math.max(textureWidth, textureHeight) <= MAX_LAYER_SIZE
			) {
				// createLayer rounds up. Avoid an extra texel if dividing by
				// density and multiplying back crosses the integer boundary.
				const capture = new DOMRect(
					dimensions.left + x / density,
					dimensions.top + y / density,
					(textureWidth * (1 - Number.EPSILON)) / density,
					(textureHeight * (1 - Number.EPSILON)) / density,
				);
				return {
					rect: capture,
					drawRect: capture,
					scale: density,
					pixelWidth: null,
					pixelHeight: null,
				};
			}
		}

		const magnification = corners.some((corner) => corner.w <= 0)
			? Infinity
			: Math.max(
					...corners.map((corner, index) => {
						const next = corners[(index + 1) % 4];
						return (
							Math.hypot(
								next.x / next.w - corner.x / corner.w,
								next.y / next.w - corner.y / corner.w,
							) / (index % 2 === 0 ? width : height)
						);
					}),
				);
		// A front-facing plane has a constant zoom, even under perspective.
		// Align both ends of the texture to its raster grid. Otherwise the
		// rounded canvas size stretches the last partial pixel across the plane.
		const projectedZoom = getFrontFacingZoom(totalMatrix);
		if (projectedZoom !== null) {
			// CSS matrix serialization can move a projected edge by a fraction
			// of a pixel. Only recover the grid within 1/1000 of a device pixel
			// on the longer axis and still require both dimensions to align.
			const extent = Math.max(dimensions.width, dimensions.height) * scale;
			const projected = extent * projectedZoom;
			const zoom =
				totalMatrix.m44 !== 1 &&
				extent > 0 &&
				Math.abs(projected - Math.round(projected)) < 0.001
					? Math.round(projected) / extent
					: projectedZoom;
			const density = scale * zoom;
			const offsetX = scale * (totalMatrix.e / totalMatrix.m44 - parentRect.x);
			const offsetY = scale * (totalMatrix.f / totalMatrix.m44 - parentRect.y);
			// When a front-facing plane covers the viewport, its edges are clipped
			// away. Anchor the texture to the element, independent of the crop,
			// and apply the fractional translation once when drawing the bitmap.
			const planeX = offsetX + dimensions.left * density;
			const planeY = offsetY + dimensions.top * density;
			if (
				!alignBackdrop &&
				(!Number.isInteger(dimensions.width * density) ||
					!Number.isInteger(dimensions.height * density)) &&
				planeX <= -1 &&
				planeY <= -1 &&
				planeX + dimensions.width * density >= parentRect.width * scale + 1 &&
				planeY + dimensions.height * density >= parentRect.height * scale + 1
			) {
				// Include both taps of the bilinear sampler at the crop boundary.
				// The source texel spacing follows the 3D axis length, while
				// the destination still covers its projected 2D extent.
				const sampling = gradientDepth
					? scale * Math.hypot(zoom, gradientDepth)
					: density;
				const ratio = density / sampling;
				const startX = Math.floor((left - dimensions.left) * sampling) - 1;
				const startY = Math.floor((top - dimensions.top) * sampling) - 1;
				const cropWidth =
					Math.ceil((right - dimensions.left) * sampling) + 1 - startX;
				const cropHeight =
					Math.ceil((bottom - dimensions.top) * sampling) + 1 - startY;
				if (Math.max(cropWidth, cropHeight) <= MAX_LAYER_SIZE) {
					const capture = new DOMRect(
						dimensions.left + startX / sampling,
						dimensions.top + startY / sampling,
						cropWidth / sampling,
						cropHeight / sampling,
					);
					return {
						rect: capture,
						drawRect: capture,
						scale: sampling,
						pixelWidth: cropWidth,
						pixelHeight: cropHeight,
						projectedRect: new DOMRect(
							planeX + startX * ratio + parentRect.x * scale,
							planeY + startY * ratio + parentRect.y * scale,
							cropWidth * ratio,
							cropHeight * ratio,
						),
					};
				}
			}

			const x = Math.floor(left * density + offsetX);
			const y = Math.floor(top * density + offsetY);
			const w = Math.ceil(right * density + offsetX) - x;
			const h = Math.ceil(bottom * density + offsetY) - y;
			const alignedWidth = w / density;
			const alignedHeight = h / density;
			// A backdrop makes a round trip through the texture. Even at integer
			// zoom, a fractional origin would interpolate the parent pixels twice.
			if (
				Math.max(w, h) <= MAX_LAYER_SIZE &&
				(alignBackdrop ||
					(!Number.isInteger(zoom) &&
						Number.isInteger(dimensions.width * density) &&
						Number.isInteger(dimensions.height * density) &&
						Math.ceil(alignedWidth * density) === w &&
						Math.ceil(alignedHeight * density) === h))
			) {
				// createLayer rounds up. A rounding error must not add a texel
				// or make a moving backdrop fall back to an unaligned texture.
				const aligned = new DOMRect(
					(x - offsetX) / density,
					(y - offsetY) / density,
					alignedWidth * density > w
						? alignedWidth * (1 - Number.EPSILON)
						: alignedWidth,
					alignedHeight * density > h
						? alignedHeight * (1 - Number.EPSILON)
						: alignedHeight,
				);
				return {
					rect: aligned,
					drawRect: aligned,
					backdropOrigin: alignBackdrop ? {x, y} : null,
					// A front-facing layer on the output grid only needs translation.
					// Projecting it as two triangles can expose a seam as the crop moves.
					projectedRect:
						directProjection &&
						!gradientDepth &&
						totalMatrix.m13 === 0 &&
						totalMatrix.m23 === 0 &&
						Number.isInteger(planeX) &&
						Number.isInteger(planeY)
							? new DOMRect(
									x + parentRect.x * scale,
									y + parentRect.y * scale,
									w,
									h,
								)
							: null,
					scale: density,
					pixelWidth: null,
					pixelHeight: null,
				};
			}
		}

		return {
			rect: precomposeRect,
			drawRect: precomposeRect,
			scale:
				scale *
				Math.max(
					1,
					Math.floor(
						Math.min(
							Math.round(magnification),
							MAX_LAYER_SIZE / (Math.max(width, height) * scale),
						),
					),
				),
			pixelWidth: null,
			pixelHeight: null,
		};
	}

	if (
		totalMatrix.b !== 0 ||
		totalMatrix.c !== 0 ||
		!(totalMatrix.a > 0) ||
		totalMatrix.a !== totalMatrix.d
	) {
		// A single canvas scale must cover both axes to keep hard stops sharp.
		// Bound extra sampling for large groups and extreme transforms.
		const density =
			preserveGradientDensity && totalMatrix.b === 0 && totalMatrix.c === 0
				? Math.max(
						scale,
						Math.min(
							scale *
								Math.max(Math.abs(totalMatrix.a), Math.abs(totalMatrix.d)),
							MAX_LAYER_SIZE /
								Math.max(precomposeRect.width, precomposeRect.height),
						),
					)
				: scale;
		return {
			rect: precomposeRect,
			drawRect: precomposeRect,
			scale: density,
			pixelWidth: null,
			pixelHeight: null,
		};
	}

	// If the layer is only scaled and translated when it is drawn (e.g. an
	// ancestor has `scale(0.9)`), rasterize it at that scale and align it to
	// the device pixel grid. Otherwise text would be rasterized at 1x and
	// resampled, shifting baselines and blurring edges.
	const layerScale = scale * totalMatrix.a;
	const deviceLeft = Math.floor(
		scale *
			(totalMatrix.a * precomposeRect.left + totalMatrix.e - parentRect.x),
	);
	const deviceTop = Math.floor(
		scale * (totalMatrix.d * precomposeRect.top + totalMatrix.f - parentRect.y),
	);
	const deviceRight = Math.ceil(
		scale *
			(totalMatrix.a * precomposeRect.right + totalMatrix.e - parentRect.x),
	);
	const deviceBottom = Math.ceil(
		scale *
			(totalMatrix.d * precomposeRect.bottom + totalMatrix.f - parentRect.y),
	);
	const pixelWidth = deviceRight - deviceLeft;
	const pixelHeight = deviceBottom - deviceTop;

	const rect = new DOMRect(
		(deviceLeft / scale - totalMatrix.e + parentRect.x) / totalMatrix.a,
		(deviceTop / scale - totalMatrix.f + parentRect.y) / totalMatrix.d,
		pixelWidth / layerScale,
		pixelHeight / layerScale,
	);

	return {
		rect,
		drawRect: rect,
		scale: layerScale,
		pixelWidth,
		pixelHeight,
	};
};

// Only capture source pixels that can affect the parent canvas.
export const getVisibleLayerGeometry = ({
	requireFullPanels,
	element,
	layer,
	filter,
	totalMatrix,
	parentRect,
}: {
	element: Element;
	layer: ReturnType<typeof getPrecomposedLayerGeometry>;
	requireFullPanels: boolean;
	filter: string | null;
	totalMatrix: DOMMatrix;
	parentRect: DOMRect;
}) => {
	const {rect, scale} = layer;
	// A plane's inverse must account for perspective division at z = 0.
	const visible = totalMatrix.is2D
		? transformDOMRect({rect: parentRect, matrix: totalMatrix.inverse()})
		: visibleSource(rect, parentRect, totalMatrix);
	if (!visible) return null;
	const width = layer.pixelWidth ?? Math.ceil(rect.width * scale);
	const height = layer.pixelHeight ?? Math.ceil(rect.height * scale);
	const xPixelsPerUnit = width / rect.width;
	const yPixelsPerUnit = height / rect.height;
	// The uniform-scale path is already aligned to the destination device
	// pixels. Other affine transforms resample the edges of the source image.
	const padding = layer.pixelWidth === null ? 1 : 0;
	// Filter lengths are scaled in the source canvas before compositing.
	// For a rightward shadow, the visible output needs samples to its left.
	const outsets = filter ? parseFilterOutsets(filter) : null;
	// The SVG fallback insets its source image by the filter's own padding.
	// Reserve that space in addition to the opposite edge's input halo.
	const inset = !('filter' in OffscreenCanvasRenderingContext2D.prototype)
		? outsets
		: null;
	let left = Math.max(
		0,
		Math.floor((visible.left - rect.left) * xPixelsPerUnit) -
			padding -
			(Math.ceil((outsets?.right ?? 0) * scale) +
				Math.ceil((inset?.left ?? 0) * scale)),
	);
	let top = Math.max(
		0,
		Math.floor((visible.top - rect.top) * yPixelsPerUnit) -
			padding -
			(Math.ceil((outsets?.bottom ?? 0) * scale) +
				Math.ceil((inset?.top ?? 0) * scale)),
	);
	let right = Math.min(
		width,
		Math.ceil((visible.right - rect.left) * xPixelsPerUnit) +
			padding +
			(Math.ceil((outsets?.left ?? 0) * scale) +
				Math.ceil((inset?.right ?? 0) * scale)),
	);
	let bottom = Math.min(
		height,
		Math.ceil((visible.bottom - rect.top) * yPixelsPerUnit) +
			padding +
			(Math.ceil((outsets?.top ?? 0) * scale) +
				Math.ceil((inset?.bottom ?? 0) * scale)),
	);
	// A singular transform has no drawable area and its inverse contains NaNs.
	if (!(right > left && bottom > top)) return null;

	// Panel dependencies follow paint order, which can differ from DOM
	// order. Measure once, then expand until no more panels intersect.
	const panels = new Set<DOMRect>();
	const children = element.getElementsByTagName('*');
	for (let i = children.length - 1; i >= 0; i--) {
		const child = children[i];
		const backdrop = getComputedStyle(child).backdropFilter;
		if (!backdrop || backdrop === 'none') continue;
		if (Math.max(width, height) <= MAX_LAYER_SIZE) return layer;
		panels.add(child.getBoundingClientRect());
	}

	let expanded = panels.size > 0;
	while (expanded) {
		expanded = false;
		for (const panel of panels) {
			const x0 = Math.max(
				0,
				Math.floor((panel.left - rect.left) * xPixelsPerUnit),
			);
			const y0 = Math.max(
				0,
				Math.floor((panel.top - rect.top) * yPixelsPerUnit),
			);
			const x1 = Math.min(
				width,
				Math.ceil((panel.right - rect.left) * xPixelsPerUnit),
			);
			const y1 = Math.min(
				height,
				Math.ceil((panel.bottom - rect.top) * yPixelsPerUnit),
			);
			if (x1 <= left || x0 >= right || y1 <= top || y0 >= bottom) continue;
			panels.delete(panel);
			if (x0 >= left && y0 >= top && x1 <= right && y1 <= bottom) continue;
			const expandedLeft = Math.min(left, x0);
			const expandedRight = Math.max(right, x1);
			const expandedTop = Math.min(top, y0);
			const expandedBottom = Math.max(bottom, y1);
			if (
				expandedRight - expandedLeft > Math.max(MAX_LAYER_SIZE, right - left) ||
				expandedBottom - expandedTop > Math.max(MAX_LAYER_SIZE, bottom - top)
			) {
				// A projected mask can otherwise discard a rounded descendant's
				// backdrop. Keep the original capture when a panel cannot fit.
				if (requireFullPanels) return layer;
				continue;
			}

			expanded = true;
			left = expandedLeft;
			right = expandedRight;
			top = expandedTop;
			bottom = expandedBottom;
		}
	}

	const pixelWidth = right - left;
	const pixelHeight = bottom - top;
	// Anchor the capture to the original raster grid. At fractional export
	// scales the full canvas is rounded up before drawImage maps it into rect.
	return {
		rect: new DOMRect(
			rect.left + left / scale,
			rect.top + top / scale,
			pixelWidth / scale,
			pixelHeight / scale,
		),
		drawRect: new DOMRect(
			rect.left + left / xPixelsPerUnit,
			rect.top + top / yPixelsPerUnit,
			pixelWidth / xPixelsPerUnit,
			pixelHeight / yPixelsPerUnit,
		),
		scale,
		pixelWidth,
		pixelHeight,
	};
};

// Crop first. A nonuniform transform can fit an enormous source entirely
// inside the viewport, in which case cropping alone saves no memory.
export const boundFilterRaster = (
	layer: ReturnType<typeof getPrecomposedLayerGeometry>,
	matrix: DOMMatrix,
	outputScale: number,
	destination: {width: number; height: number},
) => {
	const {rect} = layer;
	const longest = Math.max(rect.width, rect.height);
	if (longest * layer.scale <= MAX_LAYER_SIZE) return layer;
	const x = Math.hypot(matrix.a, matrix.b);
	const y = Math.hypot(matrix.c, matrix.d);
	// Even an identity transform can have a filter halo many times larger
	// than the destination. Bound the source after the visible crop and
	// scale the filter lengths with the same density as its content.
	if (matrix.is2D && !(x > 0 && y > 0)) return layer;
	// Preserve full resolution when the requested output itself is larger
	// than the default layer budget. Only extra offscreen input needs a cap.
	const maxWidth = Math.max(MAX_LAYER_SIZE, destination.width);
	const maxHeight = Math.max(MAX_LAYER_SIZE, destination.height);
	if (
		rect.width * layer.scale <= maxWidth &&
		rect.height * layer.scale <= maxHeight
	)
		return layer;
	const density = Math.min(
		matrix.is2D ? outputScale * Math.max(x, y) : layer.scale,
		maxWidth / rect.width,
		maxHeight / rect.height,
	);
	if (density >= layer.scale) return layer;
	return {
		...layer,
		scale: density,
		pixelWidth: rect.width * density,
		pixelHeight: rect.height * density,
	};
};

// One very long axis must not force a two-pixel edge on the other axis
// into a fraction of one sample. Capture strips at a common source density
// so spatial filters keep their CSS lengths, then shrink only the long axis.
export const getFilterStrips = ({
	layer,
	destination,
	dimensions,
	matrix,
	outputScale,
	filter,
}: {
	destination: DOMRect;
	dimensions: DOMRect;
	layer: ReturnType<typeof getPrecomposedLayerGeometry>;
	matrix: DOMMatrix;
	outputScale: number;
	filter: string;
}) => {
	const {rect: bounds} = layer;
	if (Math.max(bounds.width, bounds.height) * layer.scale <= MAX_LAYER_SIZE)
		return null;
	const horizontal = bounds.width > bounds.height;
	const x = Math.hypot(matrix.a, matrix.b);
	const y = Math.hypot(matrix.c, matrix.d);
	const along = horizontal ? x : y;
	const across = horizontal ? y : x;
	if (!(along > 0 && along < 1 && along < across)) return null;
	// Align filter padding to the output grid so a fractional outset
	// cannot shift the entire strip during the final composite.
	const origin = horizontal ? dimensions.left : dimensions.top;
	const density = along * outputScale;
	const firstPixel = Math.floor(
		Math.fround(((horizontal ? bounds.left : bounds.top) - origin) * density),
	);
	const lastPixel = Math.ceil(
		Math.fround(
			((horizontal ? bounds.right : bounds.bottom) - origin) * density,
		),
	);
	// The SVG filter fallback needs extra input around the visible area.
	// Keep those samples in each capture, but exclude them from the assembled
	// output so its pixels stay on the destination grid.
	let startPixel = firstPixel;
	let endPixel = lastPixel;
	if (lastPixel - firstPixel > MAX_LAYER_SIZE) {
		const visible = transformDOMRect({
			rect: destination,
			matrix: matrix.inverse(),
		});
		startPixel = Math.max(
			firstPixel,
			Math.floor(
				((horizontal ? visible.left : visible.top) - origin) * density,
			),
		);
		endPixel = Math.min(
			lastPixel,
			Math.ceil(
				((horizontal ? visible.right : visible.bottom) - origin) * density,
			),
		);
		if (!(endPixel > startPixel)) return null;
	}

	const extent = (endPixel - startPixel) / density;
	const rect = horizontal
		? new DOMRect(
				origin + startPixel / density,
				bounds.top,
				extent,
				bounds.height,
			)
		: new DOMRect(
				bounds.left,
				origin + startPixel / density,
				bounds.width,
				extent,
			);
	const drawRect = new DOMRect(
		layer.drawRect.left + rect.left - bounds.left,
		layer.drawRect.top + rect.top - bounds.top,
		rect.width,
		rect.height,
	);

	const thickness = horizontal ? rect.height : rect.width;
	const scale = Math.min(layer.scale, outputScale * across);
	const pitch = scale / density;
	const pixels = (lastPixel - firstPixel) * pitch;
	if (pixels <= MAX_LAYER_SIZE || thickness * scale > MAX_LAYER_SIZE)
		return null;
	const total = endPixel - startPixel;
	// A nearly singular skew can project a small viewport back to an
	// arbitrarily long input. Allow for rotation and both rounded edges.
	const diagonal =
		Math.hypot(destination.width, destination.height) * outputScale;
	if (total > Math.max(MAX_LAYER_SIZE, Math.ceil(diagonal) + 2)) return null;
	const offsetPixels = (startPixel - firstPixel) * pitch;
	const outsets = parseFilterOutsets(filter);
	// Each output strip needs neighboring filter inputs and the bilinear taps.
	// The SVG fallback also removes the filter padding from its inner viewport.
	const inset = 'filter' in OffscreenCanvasRenderingContext2D.prototype ? 1 : 2;
	const halo =
		inset *
			Math.ceil(
				scale *
					(horizontal
						? Math.max(outsets.left, outsets.right)
						: Math.max(outsets.top, outsets.bottom)),
			) +
		2;

	const stride = Math.floor((MAX_LAYER_SIZE - 2 * halo - 2) / pitch);
	// Bound repeated subtree walks on extreme transforms. Fall back to
	// the uniformly bounded raster if the halo leaves too little room.
	if (!(stride > 0) || total > 128 * stride) return null;
	return {
		scale,
		rect,
		drawRect,
		pixelWidth: horizontal ? total : thickness * scale,
		pixelHeight: horizontal ? thickness * scale : total,
		capture: async (
			draw: (rect: DOMRect) => Promise<OffscreenCanvasRenderingContext2D>,
		) => {
			const breadth = Math.ceil(thickness * scale);
			const canvas = new OffscreenCanvas(
				horizontal ? total : breadth,
				horizontal ? breadth : total,
			);
			const context = canvas.getContext('2d')!;
			for (let at = 0; at < total; at += stride) {
				const end = Math.min(at + stride, total);
				const left = Math.max(-offsetPixels, Math.floor(at * pitch) - halo);
				const right = Math.min(
					pixels - offsetPixels,
					Math.ceil(end * pitch) + halo,
				);
				const start = left / scale;
				const size = (right - left) / scale;
				const source = await draw(
					horizontal
						? new DOMRect(rect.left + start, rect.top, size, thickness)
						: new DOMRect(rect.left, rect.top + start, thickness, size),
				);
				try {
					const offset = at * pitch - left;
					const span = (end - at) * pitch;
					if (horizontal)
						context.drawImage(
							source.canvas,
							offset,
							0,
							span,
							breadth,
							at,
							0,
							end - at,
							breadth,
						);
					else
						context.drawImage(
							source.canvas,
							0,
							offset,
							breadth,
							span,
							0,
							at,
							breadth,
							end - at,
						);
				} finally {
					source.canvas.width = 0;
					source.canvas.height = 0;
				}
			}

			return context;
		},
	};
};
