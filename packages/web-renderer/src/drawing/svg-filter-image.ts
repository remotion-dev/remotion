import {localizeFilterRegion} from './filter-coordinates';
import type {applySvgFilterToPrecomposedCanvas} from './handle-filter';
import {imageBlobDataUrl} from './raster-image-loader';
import {getSvgFilterGeometry, rebaseSvgFilter} from './svg-filter-geometry';
import {turnSvgIntoDrawable} from './turn-svg-into-drawable';

// WebKit without Canvas 2D filters still supports SVG filters on HTML.
// Paint the layer inside a detached SVG so the filter sees all children
// together, before masks and group opacity. No live SVG node is needed.
export const drawSvgFilterImage = async ({
	filter,
	source,
	sourceRect,
	scale,
	element,
	context,
	origin,
	signal,
}: Parameters<typeof applySvgFilterToPrecomposedCanvas>[0] & {
	context: OffscreenCanvasRenderingContext2D;
	origin: DOMRect | null;
	signal: AbortSignal | null;
}) => {
	const {ownerDocument} = element;
	const geometry = getSvgFilterGeometry({
		zoom: null,
		filter,
		element,
		width: sourceRect.width / scale,
		height: sourceRect.height / scale,
	});
	if (!geometry) return false;
	signal?.throwIfAborted();
	localizeFilterRegion(geometry, origin);
	using resource = rebaseSvgFilter({
		geometry,
		scale,
		ownerDocument,
		primitiveOrigin: origin,
		detached: true,
	});
	const ns = 'http://www.w3.org/2000/svg';
	const svg = ownerDocument.createElementNS(ns, 'svg');
	const group = ownerDocument.createElementNS(ns, 'foreignObject');
	for (const node of [svg, group]) {
		node.setAttribute('width', String(source.width));
		node.setAttribute('height', String(source.height));
	}

	const host = ownerDocument.createElement('div');
	const left = sourceRect.left + resource.left;
	const top = sourceRect.top + resource.top;
	host.style.position = 'absolute';
	host.style.left = left + 'px';
	host.style.top = top + 'px';
	host.style.width = resource.width + 'px';
	host.style.height = resource.height + 'px';
	// The cloned user-space region is relative to the host, even when the
	// filter occupies only an inset portion of the source bitmap.
	host.style.translate = '0px';
	// WebKit clips inset and user-space inputs before feOffset runs. For a
	// region covering the whole box, keep the overflowing input until the
	// filter runs and clip only its output. Preserve bounding-box units,
	// normalized to the host (which already includes the region's offsets).
	const preserveOverflow =
		geometry.element.filterUnits.baseVal ===
			SVGUnitTypes.SVG_UNIT_TYPE_OBJECTBOUNDINGBOX &&
		resource.left <= 0 &&
		resource.top <= 0 &&
		resource.left + resource.width >= sourceRect.width &&
		resource.top + resource.height >= sourceRect.height;
	if (preserveOverflow) {
		const {clone, width, height} = resource;
		host.style.clipPath = 'inset(0)';
		clone.setAttribute('filterUnits', 'objectBoundingBox');
		for (const key of ['x', 'y', 'width', 'height'] as const) {
			const axis = key === 'x' || key === 'width' ? width : height;
			clone.setAttribute(key, String(Number(clone.getAttribute(key)) / axis));
		}
	}

	host.style.filter = resource.filter;
	const data = await imageBlobDataUrl(await source.convertToBlob(), signal);
	// WebKit can fire load on the outer SVG before decoding an HTML
	// background. An SVG image participates in the document's loading.
	const inner = ownerDocument.createElementNS(ns, 'svg');
	const image = ownerDocument.createElementNS(ns, 'image');
	inner.setAttribute('width', String(resource.width));
	inner.setAttribute('height', String(resource.height));
	// WebKit starts SourceGraphic at the element origin for an inset
	// region. An expanded region keeps the space before that origin.
	inner.setAttribute(
		'viewBox',
		[
			Math.min(left, sourceRect.left),
			Math.min(top, sourceRect.top),
			resource.width,
			resource.height,
		].join(' '),
	);
	image.setAttribute('width', String(source.width));
	image.setAttribute('height', String(source.height));
	image.setAttribute('href', data);
	if (preserveOverflow) inner.style.overflow = 'visible';
	inner.style.display = 'block';
	inner.append(image);
	host.append(inner);
	group.append(host);
	svg.append(resource.clone, group);
	const output = await turnSvgIntoDrawable(svg, null, null);
	signal?.throwIfAborted();
	context.save();
	try {
		context.resetTransform();
		context.globalAlpha = 1;
		context.globalCompositeOperation = 'copy';
		context.drawImage(output, 0, 0);
	} finally {
		context.restore();
	}

	return true;
};
