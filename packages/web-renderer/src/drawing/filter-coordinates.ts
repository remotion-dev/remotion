import type {getSvgFilterGeometry} from './svg-filter-geometry';

// Canvas filter lengths use the filtered element's CSS pixel scale.
// The WebKit fallback without Canvas 2D filters uses unzoomed lengths.
export const getSvgFilterZoom = (element: Element) =>
	'filter' in CanvasRenderingContext2D.prototype
		? (element.currentCSSZoom ?? 1)
		: 1;

// Filter regions in WebKit are relative to the nearest transformed box.
// Measure after the transform walk has removed the matrices for capture.
export const getFilterOrigin = (bounds: DOMRect, root: Element | null) => {
	if (!root) return bounds;
	const rect = root.getBoundingClientRect();
	return new DOMRect(bounds.left - rect.left, bounds.top - rect.top);
};

// WebKit treats untransformed filter coordinates as page coordinates.
// A transformed layer establishes a local coordinate system instead.
export const localizeFilterRegion = (
	geometry: NonNullable<ReturnType<typeof getSvgFilterGeometry>>,
	origin: DOMRect | null,
) => {
	if (
		origin &&
		geometry.element.filterUnits.baseVal ===
			SVGUnitTypes.SVG_UNIT_TYPE_USERSPACEONUSE
	) {
		geometry.rect.x -= origin.left;
		geometry.rect.y -= origin.top;
	}
};
