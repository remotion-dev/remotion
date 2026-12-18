import {splitAtTopLevel} from './background-image-rect';
import {parseFilterOutsets} from './filter-outsets';
import {imageBlobDataUrl} from './raster-image-loader';
import {turnSvgIntoDrawable} from './turn-svg-into-drawable';

export const drawCssFilterImage = async ({
	filter,
	ownerDocument,
	context,
	signal,
}: {
	filter: string;
	context: OffscreenCanvasRenderingContext2D;
	ownerDocument: Document;
	signal: AbortSignal | null;
}) => {
	signal?.throwIfAborted();
	const source = context.canvas;
	const ns = 'http://www.w3.org/2000/svg';
	const svg = ownerDocument.createElementNS(ns, 'svg');
	const group = ownerDocument.createElementNS(ns, 'foreignObject');
	for (const node of [svg, group]) {
		node.setAttribute('width', String(source.width));
		node.setAttribute('height', String(source.height));
	}

	const host = ownerDocument.createElement('div');
	host.style.position = 'absolute';
	// The layer already reserves room for the filter. Expanding that padding
	// again can exceed WebKit’s filter surface limit and erase large titles.
	const edges = parseFilterOutsets(filter);
	host.style.inset =
		edges.top +
		'px ' +
		edges.right +
		'px ' +
		edges.bottom +
		'px ' +
		edges.left +
		'px';
	// A fully transparent shadow contributes no ink, but WebKit inserts
	// another rounding step when it follows an opacity filter.
	host.style.filter = splitAtTopLevel(filter, ' ')
		.filter(
			(operation) =>
				!operation.startsWith('drop-shadow(') ||
				!/rgba\([^()]+,\s*0\)/.test(operation),
		)
		.join(' ');
	const data = await imageBlobDataUrl(await source.convertToBlob(), signal);
	// A CSS background or HTML image can still be empty when WebKit fires
	// load on the outer SVG. An SVG image participates in its resource loading.
	const inner = ownerDocument.createElementNS(ns, 'svg');
	const image = ownerDocument.createElementNS(ns, 'image');
	// Exclude the transparent filter padding from the inner SVG viewport.
	// Otherwise WebKit expands that padding again for the parent shadow.
	image.setAttribute('width', String(source.width));
	image.setAttribute('height', String(source.height));
	image.setAttribute('href', data);
	inner.style.display = 'block';
	inner.style.position = 'absolute';
	inner.setAttribute('width', String(source.width - edges.left - edges.right));
	inner.setAttribute(
		'height',
		String(source.height - edges.top - edges.bottom),
	);
	image.setAttribute('x', String(-edges.left));
	image.setAttribute('y', String(-edges.top));
	inner.append(image);
	host.append(inner);
	group.append(host);
	svg.append(group);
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
};
