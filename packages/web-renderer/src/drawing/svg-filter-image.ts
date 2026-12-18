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
	ownerDocument,
	context,
	origin,
	signal,
}: Parameters<typeof applySvgFilterToPrecomposedCanvas>[0] & {
	context: OffscreenCanvasRenderingContext2D;
	origin: DOMRect | null;
	signal: AbortSignal | null;
}) => {
	const geometry = getSvgFilterGeometry({
		filter,
		ownerDocument,
		width: sourceRect.width / scale,
		height: sourceRect.height / scale,
	});
	if (!geometry) return false;
	signal?.throwIfAborted();
	// WebKit resolves untransformed user-space regions in page coordinates.
	// A transformed layer establishes its own coordinate system.
	if (
		geometry.element.filterUnits.baseVal ===
		SVGUnitTypes.SVG_UNIT_TYPE_USERSPACEONUSE
	) {
		geometry.rect.x -= origin?.left ?? 0;
		geometry.rect.y -= origin?.top ?? 0;
	}

	using resource = rebaseSvgFilter({
		geometry,
		scale,
		ownerDocument,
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
	host.style.filter = resource.filter;
	const data = await imageBlobDataUrl(await source.convertToBlob(), signal);
	host.style.backgroundImage = 'url("' + data + '")';
	host.style.backgroundPosition = -left + 'px ' + -top + 'px';
	host.style.backgroundRepeat = 'no-repeat';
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
