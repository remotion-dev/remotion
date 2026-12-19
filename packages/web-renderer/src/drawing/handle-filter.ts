import {getBiggestBoundingClientRect} from '../get-biggest-bounding-client-rect';
import {splitAtTopLevel} from './background-image-rect';
import {getWiderRectAndExpand} from './clamp-rect-to-parent-bounds';
import {makeColorFilter} from './draw-backdrop-filter';
import {
	getFilterOrigin,
	localizeFilterRegion,
	getSvgFilterZoom,
} from './filter-coordinates';
import {parseFilterOutsets} from './filter-outsets';
import {getLinearLayers} from './linear-layers';
import {needsGradientGroup} from './repeating-gradient';
import {getSvgFilterGeometry, rebaseSvgFilter} from './svg-filter-geometry';
import {needsCjkFilterGroup} from './text/cjk';

/**
 * Gets the precompose rect for an element with a filter that requires precompositing.
 * Expands the element's bounding rect (including all children) to accommodate drop-shadow spread.
 */
export const getPrecomposeRectForFilter = ({
	filterRoot,
	element,
	filter,
}: {
	filterRoot: Element | null;
	element: HTMLElement | SVGElement;
	filter: string;
}): DOMRect => {
	// Use getBiggestBoundingClientRect to include all children that may overflow
	const style = getComputedStyle(element);
	const elementRect = getBiggestBoundingClientRect(
		element,
		{includePaintOutsets: true, scope: 'subtree', filterRoot},
		// A stacked background also forces the entire subtree into this layer.
		element.hasChildNodes() &&
			(getLinearLayers(style) !== null || needsGradientGroup(element, style))
			? 'stacked-gradient'
			: !('filter' in OffscreenCanvasRenderingContext2D.prototype) ||
					needsCjkFilterGroup(element, filter),
	);
	const expansion = parseFilterOutsets(filter);
	const bounds = element.getBoundingClientRect();
	const geometry = getSvgFilterGeometry({
		zoom: getSvgFilterZoom(element),
		filter,
		ownerDocument: element.ownerDocument,
		width: bounds.width,
		height: bounds.height,
	});
	if (geometry) {
		if (!('filter' in CanvasRenderingContext2D.prototype))
			localizeFilterRegion(geometry, getFilterOrigin(bounds, filterRoot));
		return getWiderRectAndExpand({
			firstRect: elementRect,
			secondRect: new DOMRect(
				bounds.left + geometry.rect.left,
				bounds.top + geometry.rect.top,
				geometry.rect.width,
				geometry.rect.height,
			),
		});
	}

	return new DOMRect(
		elementRect.left - expansion.left,
		elementRect.top - expansion.top,
		elementRect.width + expansion.left + expansion.right,
		elementRect.height + expansion.top + expansion.bottom,
	);
};

/**
 * Applies a filter when drawing a precomposed canvas to the main context.
 */
export const applyFilterToDrawOperation = ({
	computedStyle,
	context,
	filter,
	drawFn,
}: {
	computedStyle: CSSStyleDeclaration;
	context: OffscreenCanvasRenderingContext2D;
	filter: string;
	drawFn: () => void;
}) => {
	// Canvas filter opacity truncates half alpha to 127. Group alpha
	// rounds to 128 for stacked gradients. Keep the original filter
	// for other content, including positioned glyphs.
	const opacity = /^opacity\(([\d.e+-]+)\)$/;
	context.save();
	try {
		if (!('filter' in OffscreenCanvasRenderingContext2D.prototype)) {
			// WebKit ignores the entire filter list on OffscreenCanvas. Keep each
			// opacity factor even when another operation follows it.
			for (const operation of splitAtTopLevel(filter, ' ')) {
				const match = opacity.exec(operation);
				if (match) context.globalAlpha *= Math.min(1, Number(match[1]));
			}
		} else {
			const match = opacity.exec(filter);
			if (match && getLinearLayers(computedStyle) !== null)
				context.globalAlpha *= Math.min(1, Number(match[1]));
			else context.filter = filter;
		}

		drawFn();
	} finally {
		context.restore();
	}
};

// Canvas filter lengths use bitmap pixels independently of the context transform.
export const scaleFilterLengths = (filter: string, scale: number) => {
	if (scale === 1) return filter;
	return splitAtTopLevel(filter, ' ')
		.map((operation) =>
			operation.startsWith('url(')
				? operation
				: operation.replace(
						/([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)px/gi,
						(_, value: string) => `${Number(value) * scale}px`,
					),
		)
		.join(' ');
};

// OffscreenCanvas cannot resolve DOM SVG filter references. Use a document-backed
// surface only for this filter stage, then feed it into the existing group draw.
export const applySvgFilterToPrecomposedCanvas = ({
	source,
	sourceRect,
	scale,
	filter,
	ownerDocument,
}: {
	source: OffscreenCanvas;
	sourceRect: DOMRect;
	scale: number;
	filter: string;
	ownerDocument: Document;
}) => {
	// Only graphs with qualified geometry use this document-backed stage.
	// Leave other URL filters on the existing draw path without cropping input.
	const geometry = getSvgFilterGeometry({
		zoom: null,
		filter,
		ownerDocument,
		width: sourceRect.width / scale,
		height: sourceRect.height / scale,
	});
	if (!geometry) return null;
	const rebased = rebaseSvgFilter({
		geometry,
		scale,
		ownerDocument,
		primitiveOrigin: null,
		detached: false,
	});
	const canvas = ownerDocument.createElement('canvas');
	canvas.width = rebased.width;
	canvas.height = rebased.height;
	const dispose = () => {
		rebased[Symbol.dispose]();
		canvas.width = 0;
		canvas.height = 0;
	};

	try {
		const context = canvas.getContext('2d');
		if (!context) throw new Error('Could not get SVG filter context');
		using color =
			geometry.operations.length > 1 &&
			/Chrome\/|Chromium\//.test(navigator.userAgent)
				? makeColorFilter(ownerDocument, rebased.filter)
				: null;
		context.filter = color?.filter ?? rebased.filter;
		context.drawImage(
			source,
			-sourceRect.left - rebased.left,
			-sourceRect.top - rebased.top,
		);
	} catch (error) {
		dispose();
		throw error;
	}

	return {
		canvas,
		sourceX: -sourceRect.left - rebased.left,
		sourceY: -sourceRect.top - rebased.top,
		[Symbol.dispose]: dispose,
	};
};
