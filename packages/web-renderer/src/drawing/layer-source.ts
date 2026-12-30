import {getBiggestBoundingClientRect} from '../get-biggest-bounding-client-rect';
import type {InternalState} from '../internal-state';
import type {ProjectedOrigin} from './calculate-transforms';
import {getNarrowerRect} from './clamp-rect-to-parent-bounds';
import {doRectsIntersect} from './do-rects-intersect';
import {getPreTransformRect} from './get-pretransform-rect';
import {getFilterRects, scaleFilterLengths} from './handle-filter';
import type {getTexturePlacement} from './plane-geometry';
import type {planRenderPass} from './render-pass';
import {roundToExpandRect} from './round-to-expand-rect';
import {transformDOMRect} from './transform-rect-with-matrix';

// Measure each surface once. Filters expand their input, masks limit the
// result and projection maps the visible part into the parent. Resolve all
// three in layout coordinates before aligning to the surface's raster grid.
export const getLayerSource = ({
	pass,
	filterRoot,
	plane,
	rasterParent,
	preserve3d,
	snappedFill,
	rotatedText,
	bitmapOffset,
	origin,
	layoutTranslation,
}: {
	pass: ReturnType<typeof planRenderPass>;
	filterRoot: Element | null;
	plane: ReturnType<typeof getTexturePlacement>;
	rasterParent: DOMRect;
	preserve3d: boolean;
	snappedFill: DOMRect | null;
	rotatedText: boolean;
	bitmapOffset: {x: number; y: number} | null;
	origin: ProjectedOrigin | null;
	layoutTranslation: InternalState['layoutTranslation'];
}) => {
	const {
		dimensions,
		transforms,
		unfilteredOpacity,
		unitTransform,
		needsGroup,
		parentRect,
	} = pass;
	let {matrix} = pass;
	const {command, element, opacity, precompositing: effects} = transforms;
	const source = command ?? element;
	const projected = effects.needs3DTransformViaWebGL;
	const clipped = effects.needsSvgClip !== null;
	const masked = effects.needsMaskImage !== null;
	const ink =
		projected || clipped || opacity < 1
			? true
			: needsGroup || masked
				? 'zoomed'
				: null;
	let filter = effects.needsFilterPrecompositing;
	const rotated =
		rotatedText &&
		needsGroup &&
		!plane &&
		!filter &&
		!masked &&
		!effects.needsBlendMode &&
		(clipped || (!projected && unfilteredOpacity)) &&
		matrix.is2D &&
		(matrix.b || matrix.c) &&
		/Chrome\/|Chromium\//.test(navigator.userAgent) &&
		element.textContent?.trim();
	let bounds: DOMRect;
	let filterInput: DOMRect | null = null;
	if (filter) {
		// Filter lengths are in unzoomed CSS pixels. Bounds and paint must
		// see the same zoom before export density is applied.
		if (filter.includes('px'))
			filter = scaleFilterLengths(filter, element.currentCSSZoom ?? 1);
		const rects = getFilterRects({
			element: source,
			projected: plane !== null,
			filterRoot,
			filter,
			ink,
			omitShadow:
				!('filter' in OffscreenCanvasRenderingContext2D.prototype) &&
				matrix.is2D
					? (shadow) => {
							if (
								doRectsIntersect(
									transformDOMRect({rect: shadow, matrix}),
									parentRect,
								)
							)
								return false;
							// Keep the containing block even if its shadow is outside the frame.
							filter = 'opacity(1)';
							return true;
						}
					: null,
		});
		filterInput = plane?.toRaster(rects.input) ?? rects.input;
		bounds = rects.output;
	} else if (pass.boxMask) {
		if (dimensions.width <= 0 || dimensions.height <= 0) return null;
		bounds = dimensions;
	} else if (snappedFill) {
		bounds = snappedFill;
	} else {
		bounds = getBiggestBoundingClientRect(
			source,
			{
				includePaintOutsets: true,
				scope: preserve3d
					? 'root'
					: plane
						? 'projected-subtree'
						: rotated
							? 'rotated-subtree'
							: 'subtree',
				filterRoot,
			},
			ink ?? false,
		);
	}

	// A projected quad can be much larger than the visible viewport. A
	// filter may still bring pixels from outside it into the result.
	if (projected && !filter && !snappedFill) {
		const visible = getPreTransformRect(
			rasterParent,
			plane?.measure ?? matrix,
			bounds,
		);
		if (!visible) return null;
		const intersection = getNarrowerRect({
			firstRect: bounds,
			secondRect: visible,
		});
		if (intersection.width <= 0 || intersection.height <= 0) return null;
		// Mask tiles and group effects use the original layout origin.
		if (!masked && !needsGroup) bounds = intersection;
	}

	const local = plane?.toRaster(bounds) ?? bounds;
	// Rotated text and fitted bitmaps carry fractional offsets into their
	// captures. Remove that displacement from the output transform once.
	let dx = bitmapOffset?.x ?? 0;
	let dy = bitmapOffset?.y ?? 0;
	if (rotated) {
		const snapped = transforms.snapGradientBox(
			dimensions,
			new DOMRect(),
			layoutTranslation,
		);
		dx += dimensions.left - snapped.left;
		dy += dimensions.top - snapped.top;
	}

	let rect: DOMRect;
	if (dx || dy) {
		rect = roundToExpandRect(
			new DOMRect(local.x - dx, local.y - dy, local.width, local.height),
		);
		rect.x += dx;
		rect.y += dy;
		if (rotated) {
			matrix = new DOMMatrix().translate(-dx, -dy).multiply(matrix);
		} else {
			matrix = matrix.translate(-dx, -dy);
		}
	} else {
		// A plain opacity layer on a projected plane aligns to its parent's
		// device grid later. Rounding twice moves the gradient dither pattern.
		rect =
			origin && unfilteredOpacity && unitTransform && !plane && !projected
				? local
				: roundToExpandRect(local);
	}

	return {
		rect,
		matrix,
		filterInput,
		filter,
		rotatedTop: rotated ? dimensions.top : null,
	};
};
