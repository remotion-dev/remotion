import {
	calculateObjectFit,
	getVisibleOverflow,
	parseObjectFit,
} from './drawing/calculate-object-fit';
import {
	calculateTransforms,
	getIndividualTranslateZ,
} from './drawing/calculate-transforms';
import {
	getWiderRect,
	getWiderRectAndExpand,
} from './drawing/clamp-rect-to-parent-bounds';
import {
	getBoxShadowBlurMargin,
	getLayoutShadows,
} from './drawing/draw-box-shadow';
import {parseOutlineOffset, parseOutlineWidth} from './drawing/draw-outline';
import {
	getFilterOrigin,
	localizeFilterRegion,
	getSvgFilterZoom,
} from './drawing/filter-coordinates';
import {parseFilterOutsets} from './drawing/filter-outsets';
import {
	getGeneratedOverflow,
	hasGeneratedBoxes,
} from './drawing/generated-boxes';
import {getContentBox} from './drawing/get-padding-box';
import {MAX_SCALE_FACTOR} from './drawing/get-pretransform-rect';
import {
	canApplyCssTransforms,
	hasAnyTransformCssValue,
} from './drawing/has-transform';
import {makeDOMMatrix} from './drawing/make-dom-matrix';
import {isPlainBox} from './drawing/opacity';
import {
	hasScrollableOverflow,
	clipsSubtree,
	parseOverflowClipMargin,
} from './drawing/overflow-clip';
import {getSvgFilterGeometry} from './drawing/svg-filter-geometry';
import {cjk} from './drawing/text/cjk';
import {parseTextShadow} from './drawing/text/parse-text-shadow';
import {getTextDecorations} from './drawing/text/text-decoration';
import {transformDOMRect} from './drawing/transform-rect-with-matrix';
import {skipToNextNonDescendant} from './walk-tree';

/**
 * Calculates the vertical text overflow when line-height is less than 1.
 * When line-height < 1, text ascenders/descenders can extend beyond the element's bounding box.
 * Returns the extra padding needed on top and bottom.
 */
const getTextOverflowForLineHeight = (
	computedStyle: CSSStyleDeclaration,
): {top: number; bottom: number} => {
	const {lineHeight} = computedStyle;
	const fontSize = parseFloat(computedStyle.fontSize);

	if (!fontSize || isNaN(fontSize)) {
		return {top: 0, bottom: 0};
	}

	let lineHeightValue: number;

	if (lineHeight === 'normal') {
		// 'normal' is typically around 1.2, no overflow
		return {top: 0, bottom: 0};
	}

	if (lineHeight.endsWith('px')) {
		lineHeightValue = parseFloat(lineHeight) / fontSize;
	} else {
		// Unitless value or percentage
		lineHeightValue = parseFloat(lineHeight);
		if (lineHeight.endsWith('%')) {
			lineHeightValue /= 100;
		}
	}

	if (isNaN(lineHeightValue) || lineHeightValue >= 1) {
		return {top: 0, bottom: 0};
	}

	// When line-height < 1, the line box is smaller than the font-size.
	// Text can overflow by (1 - lineHeight) * fontSize split across top and bottom.
	// We apply the full amount to each side as a conservative safety margin.
	const overflow = (1 - lineHeightValue) * fontSize;

	return {top: overflow, bottom: overflow};
};

const establishesFilterCoordinates = (style: CSSStyleDeclaration) =>
	hasAnyTransformCssValue(style) ||
	Boolean(style.translate && style.translate !== 'none') ||
	Boolean(style.offsetPath && style.offsetPath !== 'none');

const localMatrix = (style: CSSStyleDeclaration) => {
	let local = makeDOMMatrix(
		style.transform === 'none' ? undefined : style.transform,
	);
	if (style.scale !== 'none')
		local = makeDOMMatrix(`scale(${style.scale})`).multiply(local);
	if (style.rotate !== 'none')
		local = makeDOMMatrix(`rotate(${style.rotate})`).multiply(local);

	// Client rects include X and Y translation. Z changes the projected
	// size of the ink even when the other transforms are two-dimensional.
	const z = getIndividualTranslateZ(style.translate);
	return z ? new DOMMatrix().translate(0, 0, z).multiply(local) : local;
};

// Include only transforms below the capture root. Measuring the actual
// local border box also handles auto-sized inline boxes and fractional sizes.
const measureInkPlane = (
	root: Element,
	element: Element,
	filterRoot: Element | null,
) => {
	if (
		!(root instanceof HTMLElement || root instanceof SVGElement) ||
		!(element instanceof HTMLElement || element instanceof SVGElement)
	)
		return null;
	// The layer transform is applied when the capture is composited. Its
	// perspective still projects children, so include the root in the walk.
	const style = getComputedStyle(root);
	using _rootTransform =
		hasAnyTransformCssValue(style) || style.translate !== 'none'
			? calculateTransforms({
					layoutTranslation: null,
					filterHandled: null,
					textMeasurement: null,
					element: root,
					rootElement: root,
					transformStyleCache: new WeakMap(),
					isolated: false,
				})
			: null;
	using measurement = calculateTransforms({
		layoutTranslation: null,
		filterHandled: null,
		textMeasurement: null,
		element,
		rootElement: root,
		transformStyleCache: new WeakMap(),
		isolated: false,
	});
	// Sample both rectangles before disposing the transform measurements.
	return {
		rect: measurement.dimensions,
		matrix: measurement.totalMatrix,
		origin: filterRoot
			? getFilterOrigin(measurement.dimensions, filterRoot)
			: null,
	};
};

const getInkMatrix = (root: Element, span: Element) => {
	let matrix = new DOMMatrix();
	for (
		let node: Element | null = span;
		node && node !== root;
		node = node.parentElement
	) {
		const style = getComputedStyle(node);
		// Motion paths rotate the local axes before the authored transform.
		// Use the painter's full measurement only when the chain needs it.
		if (style.offsetPath && style.offsetPath !== 'none') {
			const plane = measureInkPlane(root, span, null);
			if (plane) return plane.matrix;
		}

		if (canApplyCssTransforms({element: node, computedStyle: style}))
			matrix = localMatrix(style).multiply(matrix);
	}

	return matrix;
};

const transformOutsets = (
	expansion: {left: number; right: number; top: number; bottom: number},
	matrix: DOMMatrix,
	root: Element,
	node: Element,
) => {
	// Under perspective a displacement depends on where it starts.
	// Project the border box and its ink separately, including the origin.
	if (!matrix.is2D) {
		const plane = measureInkPlane(root, node, null);
		if (plane) {
			const {rect} = plane;
			const before = transformDOMRect(plane);
			const after = transformDOMRect({
				matrix: plane.matrix,
				rect: new DOMRect(
					rect.left - expansion.left,
					rect.top - expansion.top,
					rect.width + expansion.left + expansion.right,
					rect.height + expansion.top + expansion.bottom,
				),
			});
			// A plane crossing the camera can have an unbounded projection.
			const limit = MAX_SCALE_FACTOR * Math.max(...Object.values(expansion));
			const bound = (value: number) => Math.max(0, Math.min(limit, value));
			return {
				left: bound(before.left - after.left),
				right: bound(after.right - before.right),
				top: bound(before.top - after.top),
				bottom: bound(after.bottom - before.bottom),
			};
		}
	}

	const transformed = {left: 0, right: 0, top: 0, bottom: 0};
	for (const x of [-expansion.left, expansion.right]) {
		for (const y of [-expansion.top, expansion.bottom]) {
			const point = new DOMPoint(x, y, 0, 0).matrixTransform(matrix);
			transformed.left = Math.max(transformed.left, -point.x);
			transformed.right = Math.max(transformed.right, point.x);
			transformed.top = Math.max(transformed.top, -point.y);
			transformed.bottom = Math.max(transformed.bottom, point.y);
		}
	}

	return transformed;
};

// Range boxes are already in capture coordinates. Map only the missing
// ink through transforms below the root of the layer.
const getInkPadding = (
	root: Element,
	span: Element,
	computedStyle: CSSStyleDeclaration,
	allowOverhang: boolean,
) => {
	const {before, after} = getTextDecorations({
		span,
		computedStyle,
		onlyBackgroundClipText: false,
	});
	// A range measures advances. A glyph (e.g. italic f) may paint
	// past its advance on either edge even without a stroke.
	let padding =
		(parseFloat(computedStyle.webkitTextStrokeWidth) || 0) +
		(allowOverhang ? parseFloat(computedStyle.fontSize) || 0 : 0);
	for (const d of [...before, ...after]) {
		padding = Math.max(
			padding,
			Math.abs(d.underlineOffset ?? 0) +
				3 * Math.max(d.underlineThickness, d.thickness),
		);
	}

	if (!padding) return null;
	const matrix = getInkMatrix(root, span);
	const ink = transformOutsets(
		{left: padding, right: padding, top: padding, bottom: padding},
		matrix,
		root,
		span,
	);
	return {
		x: Math.ceil(Math.max(ink.left, ink.right)),
		y: Math.ceil(Math.max(ink.top, ink.bottom)),
	};
};

const getFittedInk = (
	root: Element,
	node: HTMLImageElement | HTMLCanvasElement,
	style: CSSStyleDeclaration,
	rect: DOMRect,
) => {
	const visibleOverflow = getVisibleOverflow(
		style,
		node.ownerDocument.defaultView?.navigator.userAgent ?? '',
	);
	if (!visibleOverflow) return null;
	const intrinsicSize =
		node instanceof HTMLImageElement
			? {width: node.naturalWidth, height: node.naturalHeight}
			: node;
	if (!intrinsicSize.width || !intrinsicSize.height) return null;

	// The root transform is applied when compositing the entire layer.
	const plane =
		node === root
			? {rect, matrix: new DOMMatrix()}
			: measureInkPlane(root, node, null);
	if (!plane?.matrix.is2D) return null;
	const zoom = node.currentCSSZoom ?? 1;
	const containerSize = getContentBox(plane.rect, style, zoom);
	if (containerSize.width <= 0 || containerSize.height <= 0) return null;
	const {destX, destY, destWidth, destHeight} = calculateObjectFit({
		objectFit: parseObjectFit(style.objectFit),
		objectPosition: style.objectPosition,
		visibleOverflow,
		quantizePosition: null,
		snapOrigin: null,
		contentOffset: null,
		zoom,
		intrinsicSize,
		containerSize,
	});
	if (destWidth <= 0 || destHeight <= 0) return null;
	if (
		destX >= plane.rect.left &&
		destY >= plane.rect.top &&
		destX + destWidth <= plane.rect.right &&
		destY + destHeight <= plane.rect.bottom
	)
		return null;
	return transformDOMRect({
		matrix: plane.matrix,
		rect: new DOMRect(destX, destY, destWidth, destHeight),
	});
};

// A local axis need not line up with the capture axes under transforms.
const hasTransformedAncestorOrSelf = (element: Element) => {
	for (let node: Element | null = element; node; node = node.parentElement) {
		const style = getComputedStyle(node);
		if (hasAnyTransformCssValue(style) || style.perspective !== 'none')
			return true;
	}

	return false;
};

export const getBiggestBoundingClientRect = (
	element: HTMLElement | SVGElement,
	{
		scope,
		includePaintOutsets,
		filterRoot: inheritedFilterRoot,
	}: {
		scope: 'root' | 'subtree' | 'rotated-subtree' | 'projected-subtree';
		includePaintOutsets: boolean;
		filterRoot: Element | null;
	},
	filterMode: boolean | 'stacked-gradient' | 'zoomed' = false,
) => {
	const treeWalker = document.createTreeWalker(
		element,
		NodeFilter.SHOW_ELEMENT,
	);
	const range = document.createRange();
	// Even an unzoomed layer can contain filters with zoomed outsets.
	// Find them in the same walk without adding text padding to ordinary layers.
	const includeDescendantFilters = filterMode === 'zoomed' ? false : filterMode;
	const allowOverhang =
		includeDescendantFilters === 'stacked-gradient' ||
		(includeDescendantFilters && cjk.test(element.textContent ?? ''));
	// A false entry tracks an unzoomed filter until a zoomed descendant
	// needs its outsets. A true entry includes the filter for the entire subtree.
	const filteredSubtrees = filterMode ? new Map<Element, boolean>() : null;
	let rootFilterSpace = inheritedFilterRoot;
	let mostLeft = Infinity;
	let mostTop = Infinity;
	let mostRight = -Infinity;
	let mostBottom = -Infinity;
	let xClipAncestor: Element | null = null;
	let yClipAncestor: Element | null = null;

	while (true) {
		const computedStyle = getComputedStyle(treeWalker.currentNode as Element);
		// The capture root establishes filter coordinates, but its matrix is
		// already accounted for outside the descendant outsets.
		if (filteredSubtrees && treeWalker.currentNode === element) {
			if (
				establishesFilterCoordinates(computedStyle) &&
				canApplyCssTransforms({computedStyle, element})
			)
				rootFilterSpace = element;
		}

		// A hidden subtree has no layout box. Its empty client rect would
		// extend a distant filter surface all the way to the viewport origin.
		if (
			filterMode &&
			treeWalker.currentNode !== element &&
			computedStyle.display === 'none'
		) {
			if (!skipToNextNonDescendant(treeWalker)) break;
			continue;
		}

		// A contents wrapper has no box or paint outsets, but its direct
		// text and descendant boxes still contribute to the filter surface.
		const boxless =
			includeDescendantFilters === 'stacked-gradient' &&
			computedStyle.display === 'contents' &&
			treeWalker.currentNode !== element;
		// Keep existing layer bounds for other captures. Filtered text and stacked gradients
		// project local outline padding through descendant transforms.
		const extent =
			!boxless &&
			includePaintOutsets &&
			(!allowOverhang ||
				(computedStyle.outlineStyle !== 'none' &&
					computedStyle.outlineStyle !== 'hidden'))
				? Math.max(
						0,
						parseOutlineWidth(computedStyle.outlineWidth) +
							parseOutlineOffset(computedStyle.outlineOffset),
					)
				: 0;
		let outline = {left: extent, right: extent, top: extent, bottom: extent};
		const currentElement = treeWalker.currentNode as Element;
		const transparentWrapper =
			scope === 'projected-subtree' &&
			currentElement !== element &&
			currentElement instanceof HTMLDivElement &&
			currentElement.childNodes.length === 1 &&
			currentElement.firstElementChild &&
			computedStyle.opacity !== '1' &&
			computedStyle.filter === 'none' &&
			computedStyle.backgroundColor === 'rgba(0, 0, 0, 0)' &&
			computedStyle.overflow === 'visible' &&
			isPlainBox(currentElement, computedStyle) &&
			!hasGeneratedBoxes(currentElement);
		let rect =
			boxless || transparentWrapper
				? null
				: currentElement.getBoundingClientRect();
		// Isolated layers must also contain the visible part of a fitted bitmap.
		if (
			rect &&
			includePaintOutsets &&
			(currentElement instanceof HTMLImageElement ||
				currentElement instanceof HTMLCanvasElement)
		) {
			const ink = getFittedInk(element, currentElement, computedStyle, rect);
			if (ink) rect = getWiderRect({firstRect: rect, secondRect: ink});
		}

		// A scaled SVG can paint beyond its layout bounds when Chromium
		// aligns the viewport before applying a descendant transform.
		if (
			rect &&
			includePaintOutsets &&
			currentElement !== element &&
			currentElement instanceof SVGSVGElement &&
			!currentElement.ownerSVGElement &&
			/Chrome\/|Chromium\//.test(
				currentElement.ownerDocument.defaultView?.navigator.userAgent ?? '',
			) &&
			(rect.width > parseFloat(computedStyle.width) ||
				rect.height > parseFloat(computedStyle.height))
		) {
			const plane = measureInkPlane(element, currentElement, null);
			if (plane?.matrix.is2D) {
				const painted = transformDOMRect(plane);
				if (
					painted.left < rect.left ||
					painted.top < rect.top ||
					painted.right > rect.right ||
					painted.bottom > rect.bottom
				) {
					rect = getWiderRectAndExpand({firstRect: rect, secondRect: painted});
				}
			}
		}

		// Bound source pixels before expanding for the filter. A single-axis
		// clip still allows descendants to extend in the other direction.
		const clipped =
			!boxless &&
			(computedStyle.overflow === 'clip' ||
				hasScrollableOverflow(computedStyle)) &&
			clipsSubtree(currentElement, computedStyle, null);
		if (clipped && rect) {
			const {margin} = parseOverflowClipMargin(
				computedStyle,
				computedStyle.overflow,
			);
			if (margin) {
				const outsets = transformOutsets(
					{left: margin, right: margin, top: margin, bottom: margin},
					getInkMatrix(element, currentElement),
					element,
					currentElement,
				);
				rect = new DOMRect(
					rect.left - outsets.left,
					rect.top - outsets.top,
					rect.width + outsets.left + outsets.right,
					rect.height + outsets.top + outsets.bottom,
				);
			}
		}

		if (
			includePaintOutsets &&
			!clipped &&
			(boxless || computedStyle.overflow !== 'hidden')
		) {
			for (const child of currentElement.childNodes) {
				if (!(child instanceof Text)) continue;
				range.selectNodeContents(child);
				const textRect = range.getBoundingClientRect();
				if (textRect.width > 0 && textRect.height > 0) {
					const pad = getInkPadding(
						element,
						currentElement,
						computedStyle,
						allowOverhang,
					);
					const ink = pad
						? new DOMRect(
								textRect.left - pad.x,
								textRect.top - pad.y,
								textRect.width + 2 * pad.x,
								textRect.height + 2 * pad.y,
							)
						: textRect;
					// A projected layer rounds the union after moving it to the raster grid.
					rect = rect
						? scope === 'rotated-subtree' || scope === 'projected-subtree'
							? getWiderRect({firstRect: rect, secondRect: ink})
							: getWiderRectAndExpand({firstRect: rect, secondRect: ink})
						: ink;
				}
			}
		}

		if (!rect) {
			const parent = currentElement.parentElement;
			if (parent && filteredSubtrees?.has(parent))
				filteredSubtrees.set(currentElement, filteredSubtrees.get(parent)!);
			if (!treeWalker.nextNode()) break;
			continue;
		}

		// Calculate text overflow for elements with line-height < 1
		const textOverflow = includePaintOutsets
			? getTextOverflowForLineHeight(computedStyle)
			: {top: 0, bottom: 0};

		// Include ink outside the element's layout box.
		const textShadows = includePaintOutsets
			? parseTextShadow(computedStyle.textShadow)
			: [];
		const shadows = boxless
			? textShadows
			: includePaintOutsets
				? [
						...getLayoutShadows(currentElement, computedStyle.boxShadow),
						...textShadows,
					]
				: [];
		// Blend-only layers also paint scaled box shadows.
		const zoomed = (currentElement.currentCSSZoom ?? 1) !== 1;
		const includeShadowInk = includeDescendantFilters || zoomed;
		let shadowLeft = 0;
		let shadowRight = 0;
		let shadowTop = 0;
		let shadowBottom = 0;

		for (const shadow of shadows) {
			if (!('inset' in shadow && shadow.inset)) {
				// Group opacity can expose faint pixels beyond one blur radius,
				// regardless of whether the subtree contains CJK text.
				const blur =
					includeShadowInk && 'inset' in shadow
						? getBoxShadowBlurMargin(shadow.blurRadius)
						: shadow.blurRadius;
				shadowLeft = Math.max(
					shadowLeft,
					Math.abs(Math.min(shadow.offsetX, 0)) +
						blur +
						Math.max(0, shadow.spreadRadius),
				);
				shadowRight = Math.max(
					shadowRight,
					Math.max(shadow.offsetX, 0) + blur + Math.max(0, shadow.spreadRadius),
				);
				shadowTop = Math.max(
					shadowTop,
					Math.abs(Math.min(shadow.offsetY, 0)) +
						blur +
						Math.max(0, shadow.spreadRadius),
				);
				shadowBottom = Math.max(
					shadowBottom,
					Math.max(shadow.offsetY, 0) + blur + Math.max(0, shadow.spreadRadius),
				);
			}
		}

		// Project the generated surface with the same matrix as shadow ink.
		const overflow =
			includePaintOutsets &&
			!boxless &&
			currentElement instanceof HTMLDivElement &&
			!currentElement.hasChildNodes()
				? getGeneratedOverflow(currentElement, computedStyle)
				: 0;
		const generated = overflow > 0 && hasGeneratedBoxes(currentElement);
		if (generated) shadowBottom = Math.max(shadowBottom, overflow);

		// Opacity groups need the transformed box shadow even when text
		// overhang is disabled. Keep the text-only padding independent.
		const transformedBoxShadow =
			includeShadowInk &&
			shadows.some((shadow) => 'inset' in shadow && !shadow.inset);
		const shadowMatrix =
			generated || ((allowOverhang || transformedBoxShadow) && shadows.length)
				? getInkMatrix(element, currentElement)
				: null;
		if (shadowMatrix && currentElement !== element) {
			const transformed = transformOutsets(
				{
					left: shadowLeft,
					right: shadowRight,
					top: shadowTop,
					bottom: shadowBottom,
				},
				shadowMatrix,
				element,
				currentElement,
			);
			shadowLeft = transformed.left;
			shadowRight = transformed.right;
			shadowTop = transformed.top;
			shadowBottom = transformed.bottom;
		}

		if (shadowMatrix && textShadows.length) {
			const matrix = shadowMatrix;
			// drawText transforms offsets as vectors but uses a single bitmap-space
			// blur in both directions, including under nonuniform scaling.
			const blurScale = Math.hypot(matrix.a, matrix.b);
			for (const shadow of textShadows) {
				const offsetX = shadow.offsetX * matrix.a + shadow.offsetY * matrix.c;
				const offsetY = shadow.offsetX * matrix.b + shadow.offsetY * matrix.d;
				const margin = Math.ceil(2 * shadow.blurRadius * blurScale);
				shadowLeft = Math.max(shadowLeft, margin - offsetX);
				shadowRight = Math.max(shadowRight, margin + offsetX);
				shadowTop = Math.max(shadowTop, margin - offsetY);
				shadowBottom = Math.max(shadowBottom, margin + offsetY);
			}
		}

		if (extent && allowOverhang && currentElement !== element) {
			outline = transformOutsets(
				outline,
				getInkMatrix(element, currentElement),
				element,
				currentElement,
			);
		}

		const filterOutsets = {left: 0, right: 0, top: 0, bottom: 0};
		// The walker visits parents first. Only build the transform chain for
		// elements affected by a filter below the capture root.
		const inherited = currentElement.parentElement
			? filteredSubtrees?.get(currentElement.parentElement)
			: undefined;
		const scrollClip = clipped && hasScrollableOverflow(computedStyle);
		const filtered =
			(filteredSubtrees || scrollClip) &&
			currentElement !== element &&
			((!boxless && computedStyle.filter !== 'none') ||
				inherited !== undefined);
		// Descendant zoom cannot expand a clipped axis later in the walk.
		// Include the filter around the clipping box itself before pruning.
		const clipsX = !boxless && computedStyle.overflowX === 'clip';
		const clipsY = !boxless && computedStyle.overflowY === 'clip';
		const hiddenOverflow = !boxless && computedStyle.overflow === 'hidden';
		const includeFilterInk =
			includeDescendantFilters ||
			zoomed ||
			inherited ||
			hiddenOverflow ||
			scrollClip ||
			clipsX ||
			clipsY;
		if (filtered)
			filteredSubtrees?.set(currentElement, Boolean(includeFilterInk));
		if (filtered && includeFilterInk) {
			const ancestors: Element[] = [];
			for (
				let ancestor = treeWalker.currentNode as Element;
				ancestor !== element;
				ancestor = ancestor.parentElement!
			)
				ancestors.push(ancestor);
			let matrix = new DOMMatrix();
			let filterRoot = rootFilterSpace;
			for (const ancestor of ancestors.reverse()) {
				const style = getComputedStyle(ancestor);
				if (style.display === 'contents') continue;
				if (canApplyCssTransforms({computedStyle: style, element: ancestor})) {
					// A path changes the axes for every filter below it. The measured
					// plane already includes the chain up to the capture root.
					const plane =
						style.offsetPath && style.offsetPath !== 'none'
							? measureInkPlane(element, ancestor, null)
							: null;
					matrix = plane?.matrix ?? matrix.multiply(localMatrix(style));
					if (establishesFilterCoordinates(style)) filterRoot = ancestor;
				}

				const expansion = parseFilterOutsets(style.filter);
				// The child renderer paints into the declared SVG filter region.
				// Include it once at its owner, before applying ancestor filter outsets.
				if (ancestor === currentElement && style.filter.includes('url(')) {
					const localize = !('filter' in CanvasRenderingContext2D.prototype);
					const plane = !matrix.isIdentity
						? measureInkPlane(element, ancestor, localize ? filterRoot : null)
						: null;
					const bounds = plane?.rect ?? ancestor.getBoundingClientRect();
					const {width, height} = bounds;
					const geometry = getSvgFilterGeometry({
						zoom: getSvgFilterZoom(ancestor),
						filter: style.filter,
						ownerDocument: ancestor.ownerDocument,
						width,
						height,
					});
					if (geometry) {
						// Match the child layer's page-relative region before sizing the parent.
						if (localize)
							localizeFilterRegion(
								geometry,
								plane?.origin ?? getFilterOrigin(bounds, filterRoot),
							);
						expansion.left = Math.max(0, -geometry.rect.left);
						expansion.top = Math.max(0, -geometry.rect.top);
						expansion.right = Math.max(0, geometry.rect.right - width);
						expansion.bottom = Math.max(0, geometry.rect.bottom - height);
					}
				}

				// SVG regions above already use measured bounds. Scale CSS
				// outsets before transforming the descendant's ink.
				if (style.filter.includes('px') && !style.filter.includes('url(')) {
					const zoom = ancestor.currentCSSZoom ?? 1;
					expansion.left *= zoom;
					expansion.top *= zoom;
					expansion.right *= zoom;
					expansion.bottom *= zoom;
				}

				const transformed = transformOutsets(
					expansion,
					matrix,
					element,
					ancestor,
				);
				filterOutsets.left += transformed.left;
				filterOutsets.right += transformed.right;
				filterOutsets.top += transformed.top;
				filterOutsets.bottom += transformed.bottom;
			}
		}

		// The clipping box already includes its own ink. Descendants can only
		// extend the bounds along the visible axis until we leave that subtree.
		if (xClipAncestor && !xClipAncestor.contains(currentElement))
			xClipAncestor = null;
		if (yClipAncestor && !yClipAncestor.contains(currentElement))
			yClipAncestor = null;
		if (!xClipAncestor) {
			mostLeft = Math.min(
				mostLeft,
				rect.left - outline.left - shadowLeft - filterOutsets.left,
			);
			mostRight = Math.max(
				mostRight,
				rect.right + outline.right + shadowRight + filterOutsets.right,
			);
		}

		if (!yClipAncestor) {
			mostTop = Math.min(
				mostTop,
				rect.top -
					outline.top -
					shadowTop -
					textOverflow.top -
					filterOutsets.top,
			);
			mostBottom = Math.max(
				mostBottom,
				rect.bottom +
					outline.bottom +
					shadowBottom +
					textOverflow.bottom +
					filterOutsets.bottom,
			);
		}

		if (scope === 'root') break;

		if (
			clipsX !== clipsY &&
			!(clipsX ? xClipAncestor : yClipAncestor) &&
			clipsSubtree(currentElement, computedStyle, null) &&
			!hasTransformedAncestorOrSelf(currentElement)
		) {
			if (clipsX) xClipAncestor = currentElement;
			else yClipAncestor = currentElement;
		}

		// A hidden SVG viewport clips its own graphics. Only HTML wrappers
		// can have mixed branches in the deferred overflow painter.
		if (
			(xClipAncestor && yClipAncestor) ||
			clipped ||
			(hiddenOverflow &&
				(!(currentElement instanceof HTMLElement) ||
					clipsSubtree(currentElement, computedStyle, null)))
		) {
			if (!skipToNextNonDescendant(treeWalker)) {
				break;
			}

			continue;
		}

		if (!treeWalker.nextNode()) {
			break;
		}
	}

	return new DOMRect(
		mostLeft,
		mostTop,
		mostRight - mostLeft,
		mostBottom - mostTop,
	);
};
