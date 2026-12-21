import {parseFilterOutsets} from './filter-outsets';
import {transformDOMRect} from './transform-rect-with-matrix';

export const MAX_LAYER_SIZE = 4096;

export const getPrecomposedLayerGeometry = ({
	precomposeRect,
	dimensions,
	totalMatrix,
	parentRect,
	scale,
	is3DPrecomposition,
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
		if (
			totalMatrix.m14 === 0 &&
			totalMatrix.m24 === 0 &&
			totalMatrix.m44 > 0 &&
			totalMatrix.b === 0 &&
			totalMatrix.c === 0 &&
			totalMatrix.a === totalMatrix.d &&
			totalMatrix.a > totalMatrix.m44
		) {
			const projectedZoom = totalMatrix.a / totalMatrix.m44;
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
			if (
				!Number.isInteger(zoom) &&
				// Keep the existing sampling for boxes with subpixel projected sizes.
				Number.isInteger(dimensions.width * density) &&
				Number.isInteger(dimensions.height * density) &&
				Math.max(w, h) <= MAX_LAYER_SIZE &&
				// createLayer rounds its allocation up. Avoid a spurious extra texel.
				Math.ceil((w / density) * density) === w &&
				Math.ceil((h / density) * density) === h
			) {
				const aligned = new DOMRect(
					(x - offsetX) / density,
					(y - offsetY) / density,
					w / density,
					h / density,
				);
				return {
					rect: aligned,
					drawRect: aligned,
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
	layer,
	filter,
	totalMatrix,
	parentRect,
}: {
	layer: ReturnType<typeof getPrecomposedLayerGeometry>;
	filter: string | null;
	totalMatrix: DOMMatrix;
	parentRect: DOMRect;
}) => {
	const {rect, scale} = layer;
	const visible = transformDOMRect({
		rect: parentRect,
		matrix: totalMatrix.inverse(),
	});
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
	const left = Math.max(
		0,
		Math.floor((visible.left - rect.left) * xPixelsPerUnit) -
			padding -
			Math.ceil((outsets?.right ?? 0) * scale),
	);
	const top = Math.max(
		0,
		Math.floor((visible.top - rect.top) * yPixelsPerUnit) -
			padding -
			Math.ceil((outsets?.bottom ?? 0) * scale),
	);
	const right = Math.min(
		width,
		Math.ceil((visible.right - rect.left) * xPixelsPerUnit) +
			padding +
			Math.ceil((outsets?.left ?? 0) * scale),
	);
	const bottom = Math.min(
		height,
		Math.ceil((visible.bottom - rect.top) * yPixelsPerUnit) +
			padding +
			Math.ceil((outsets?.top ?? 0) * scale),
	);
	// A singular transform has no drawable area and its inverse contains NaNs.
	if (!(right > left && bottom > top)) return null;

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
