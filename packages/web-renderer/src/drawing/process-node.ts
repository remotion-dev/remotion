import {Internals, type LogLevel} from 'remotion';
import {getBiggestBoundingClientRect} from '../get-biggest-bounding-client-rect';
import type {InternalState} from '../internal-state';
import {createLayer} from '../take-screenshot';
import {splitAtTopLevel} from './background-image-rect';
import {
	calculateTransforms,
	hasOwnFractionalScroll,
	type ProjectedOrigin,
	type TextMeasurement,
	type TransformStyleCache,
} from './calculate-transforms';
import {
	getNarrowerRect,
	getWiderRectAndExpand,
} from './clamp-rect-to-parent-bounds';
import {drawCssFilterImage} from './css-filter-image';
import {doRectsIntersect} from './do-rects-intersect';
import {drawDepthShear} from './draw-depth-shear';
import {drawElement, prepareShadowBox} from './draw-element';
import {drawPerspectiveFill} from './draw-perspective-fill';
import type {DrawFn} from './drawn-fn';
import {getFilterOrigin, getSvgFilterZoom} from './filter-coordinates';
import {hasGeneratedBoxes} from './generated-boxes';
import {generatedPlane, drawPaddedPlane} from './generated-plane';
import {
	getPrecomposedLayerGeometry,
	getVisibleLayerGeometry,
} from './get-precomposed-layer-geometry';
import {
	getPrecomposeRectFor3DTransform,
	handle3dTransform,
} from './handle-3d-transform';
import {
	applyFilterToDrawOperation,
	applySvgFilterToPrecomposedCanvas,
	scaleFilterLengths,
	getPrecomposeRectForFilter,
} from './handle-filter';
import {
	getPrecomposeRectForMask,
	handleMask,
	handleSvgClip,
} from './handle-mask';
import {
	hasHardImageEdges,
	supportsProjectedGroups,
} from './has-hard-image-edges';
import {hasTranslatedBounds} from './has-translated-bounds';
import {getInsetPaint} from './inset-paint';
import {hasPreserve3dParent, preserves3d} from './isolation';
import {getLinearLayers} from './linear-layers';
import {
	drawWebKitOpacityFill,
	isWebKit,
	drawOpacityGroup,
	isSingleBackgroundFill,
	hasPlainBoxPaint,
	isPlainBox,
	wrapsSingleFill,
	setOpacity,
} from './opacity';
import {parseLinearGradient} from './parse-linear-gradient';
import {roundToExpandRect} from './round-to-expand-rect';
import {scaleRect} from './scale-rect';
import {createSvgClipMask, drawWebKitClipFill} from './svg-clip-mask';
import {drawSvgFilterImage} from './svg-filter-image';
import {setTransform} from './transform';
import {transformDOMRect} from './transform-rect-with-matrix';

// Only opacity groups containing a WebKit SVG fallback need the extra
// readback for the final blend. Each layer owns a fresh canvas.
const svgFilterSurfaces = new WeakSet<OffscreenCanvas>();

export type ProcessNodeReturnValue =
	| {type: 'continue'; cleanupAfterChildren: null | (() => void)}
	| {type: 'skip-children'}
	| {type: 'captured-subtree'};

// Generated boxes have no DOM nodes. A hidden host can still paint a
// decoration that restores visibility, including inside another hidden group.
const hasVisibleDecoration = (element: Element) =>
	hasGeneratedBoxes(element) &&
	['::before', '::after'].some((pseudo) => {
		const style = getComputedStyle(element, pseudo);
		return (
			style.content === '""' &&
			style.visibility === 'visible' &&
			style.display !== 'none'
		);
	});

const hasVisibleFilterContent = (
	element: Element,
	visibility: InternalState['visibility'],
) => {
	if (hasVisibleDecoration(element)) return true;
	for (const child of element.querySelectorAll('*')) {
		const visible =
			(visibility.get(child) ?? getComputedStyle(child).visibility) ===
			'visible';
		if (!visible && !hasVisibleDecoration(child)) continue;
		if (child.getClientRects().length) return true;

		// A display:contents child has no box. Measure only its direct text
		// so a hidden descendant or collapsed whitespace cannot activate a flood.
		if (!visible || getComputedStyle(child).display !== 'contents') continue;
		for (const node of child.childNodes) {
			if (node.nodeType !== Node.TEXT_NODE) continue;
			const range = child.ownerDocument.createRange();
			range.selectNodeContents(node);
			for (const rect of range.getClientRects()) {
				if (rect.width > 0 && rect.height > 0) return true;
			}
		}
	}

	return false;
};

const hasVisibleSvgDescendant = (svg: SVGSVGElement): boolean => {
	for (const descendant of svg.querySelectorAll('*')) {
		if (
			descendant instanceof SVGUseElement ||
			getComputedStyle(descendant).visibility === 'visible'
		) {
			return true;
		}
	}

	return false;
};

// The render scaffold sits inside a `visibility: hidden` wrapper, so elements
// without an explicit `visibility: visible` override compute as `"hidden"`.
// Respect stylesheet `visibility: visible` overrides first, then walk inline
// `style.visibility` up to `rootElement` while retaining native SVG rendering
// when an inline-hidden `<svg>` contains an explicitly visible descendant.
export const isHiddenInComposition = (
	element: HTMLElement | SVGElement,
	rootElement: HTMLElement | SVGElement,
	computedStyle: CSSStyleDeclaration,
): boolean => {
	if (computedStyle.visibility === 'visible') {
		return false;
	}

	let node: HTMLElement | SVGElement | null = element;
	while (node) {
		const value = node.style?.visibility;
		if (value) {
			const hidden = value === 'hidden' || value === 'collapse';
			if (
				hidden &&
				element instanceof SVGSVGElement &&
				hasVisibleSvgDescendant(element)
			) {
				return false;
			}

			return hidden;
		}

		if (node === rootElement) {
			return false;
		}

		node = node.parentElement;
	}

	return false;
};

const isProjectedSolid = (
	element: HTMLElement | SVGElement,
	transforms: ReturnType<typeof calculateTransforms>,
) => {
	const {computedStyle, precompositing, opacity} = transforms;
	if (
		!precompositing.needs3DTransformViaWebGL ||
		precompositing.needsMaskImage ||
		precompositing.needsFilterPrecompositing ||
		precompositing.needsBlendMode ||
		precompositing.needsSvgClip ||
		(precompositing.needsIsolation && opacity === 1) ||
		computedStyle.filter !== 'none' ||
		!isSingleBackgroundFill(element, computedStyle) ||
		!computedStyle.backgroundColor.startsWith('rgb(')
	)
		return false;
	return true;
};

// Without perspective or in-plane rotation, flattening a solid child drops
// its depth but keeps a rectangle. Rasterize its edges once in device space.
const projectsToRect = (m: DOMMatrix) =>
	m.b === 0 &&
	m.c === 0 &&
	m.m14 === 0 &&
	m.m24 === 0 &&
	m.m44 === 1 &&
	m.a !== 0 &&
	m.d !== 0 &&
	[m.a, m.d, m.e, m.f].every(Number.isFinite);

// Depth partitioning and painting must use the same plane. Otherwise
// the split can cut through the wrong card after snapping a layer origin.
export const getProjectedFill = (
	element: HTMLElement | SVGElement,
	transforms: ReturnType<typeof calculateTransforms>,
	origin: ProjectedOrigin | null,
) => {
	if (!isProjectedSolid(element, transforms)) return null;
	const {totalMatrix, opacity} = transforms;
	const agent = element.ownerDocument.defaultView?.navigator.userAgent ?? '';
	if (!/Chrome\/|Chromium\//.test(agent)) return null;
	const in3DGroup = hasPreserve3dParent(element);
	// Inside a flattened software layer an orthographic face remains a
	// rectangle. Use its snapped bounds for both the split and the fill.
	if (
		origin &&
		in3DGroup &&
		hasHardImageEdges() &&
		projectsToRect(totalMatrix) &&
		(totalMatrix.m13 !== 0 || totalMatrix.m23 !== 0)
	) {
		const snapped = transforms.getProjectedFillGeometry(origin);
		if (snapped.dimensions !== transforms.dimensions)
			return {in3DGroup, ...snapped};
	}

	// A nested face is composited into its parent's local surface. Even on
	// software Chrome it must use the same grid for depth sorting and paint.
	if (in3DGroup && !origin && !supportsProjectedGroups(agent)) return null;
	// Accelerated Chromium applies solid face opacity before edge
	// coverage, including when perspective makes the divisor vary by pixel.
	if (opacity !== 1 && hasHardImageEdges()) return null;
	// Orthographic rotation changes the projected edges even though w stays
	// constant. Pure depth shears leave the rectangle unchanged.
	if (totalMatrix.m14 === 0 && totalMatrix.m24 === 0) {
		if (!in3DGroup || hasHardImageEdges()) return null;
		if (opacity !== 1 && totalMatrix.m44 !== 1) return null;
		const tilted = totalMatrix.m13 !== 0 || totalMatrix.m23 !== 0;
		const unchanged =
			totalMatrix.a === 1 &&
			totalMatrix.d === 1 &&
			totalMatrix.b === 0 &&
			totalMatrix.c === 0;
		if (totalMatrix.m44 === 1 && (!tilted || unchanged)) return null;
	}

	const geometry = transforms.getProjectedFillGeometry(origin);
	if (opacity !== 1 || origin) {
		// drawPerspectiveFill rejects a face crossing the camera plane. Use
		// layout bounds for both the fallback texture and depth splitting.
		// The minimum w is at a corner since w is affine on this rectangle.
		const {matrix, dimensions} = geometry;
		const x = matrix.m14 < 0 ? dimensions.right : dimensions.left;
		const y = matrix.m24 < 0 ? dimensions.bottom : dimensions.top;
		if (matrix.transformPoint({x, y}).w <= 0) return null;
	}

	return {in3DGroup, ...geometry};
};

// Aligned opacity layers can move the capture by the inverse of a CSS
// translation. Keep that displacement separate from the layout offset so
// the next snapped child still moves by the fractional part of the transform.
const rebaseProjectedOrigin = (
	root: Element,
	layer: DOMRect,
	origin: ProjectedOrigin,
): ProjectedOrigin => {
	const x = layer.x - Math.round(layer.x - origin.x);
	const y = layer.y - Math.round(layer.y - origin.y);
	return {
		root,
		includesTranslation: false,
		x,
		y,
		pendingX: (origin.pendingX ?? 0) + (origin.x - x),
		pendingY: (origin.pendingY ?? 0) + (origin.y - y),
	};
};

// Chromium positions a tilted card at a snapped layout origin. The DOM
// still measures its contents relative to the original fractional box.
// Translate between the two spaces once, keeping CSS motion in the matrix.
const getTexturePlacement = (
	element: HTMLElement | SVGElement,
	transforms: ReturnType<typeof calculateTransforms>,
	origin: ProjectedOrigin | null,
) => {
	const {precompositing, dimensions, totalMatrix} = transforms;
	const mask = precompositing.needsMaskImage;
	if (
		(mask?.type === 'layers' &&
			mask.layers.some((layer) => layer?.type === 'svg-mask')) ||
		(precompositing.needsSvgClip &&
			typeof precompositing.needsSvgClip !== 'string') ||
		precompositing.needsFilterPrecompositing?.includes('url(') ||
		// A flat child inside a projected surface still uses the plane’s pixel grid.
		(!origin &&
			totalMatrix.m14 === 0 &&
			totalMatrix.m24 === 0 &&
			totalMatrix.m13 === 0 &&
			totalMatrix.m23 === 0) ||
		(!origin &&
			Number.isInteger(dimensions.x) &&
			Number.isInteger(dimensions.y) &&
			!transforms.hasIndividualTranslation()) ||
		!Number.isInteger(dimensions.width) ||
		!Number.isInteger(dimensions.height) ||
		!(element instanceof HTMLDivElement) ||
		hasPreserve3dParent(element) ||
		!/Chrome\/|Chromium\//.test(navigator.userAgent)
	)
		return null;
	const projected = transforms.getProjectedFillGeometry(origin);
	// Motion paths and fractional scrollers retain the original measurement.
	if (projected.dimensions === dimensions) return null;
	const left = Math.round(projected.dimensions.x);
	const top = Math.round(projected.dimensions.y);
	const dx = left - dimensions.x;
	const dy = top - dimensions.y;
	const matrix = projected.matrix.translate(
		projected.dimensions.x - left,
		projected.dimensions.y - top,
	);
	return {
		matrix,
		measure: matrix.translate(dx, dy),
		origin: {
			root: element,
			includesTranslation: true,
			pendingX: null,
			pendingY: null,
			x: -dx,
			y: -dy,
		},
		toRaster: (rect: DOMRect) =>
			new DOMRect(rect.x + dx, rect.y + dy, rect.width, rect.height),
		toLayout: (rect: DOMRect) =>
			new DOMRect(rect.x - dx, rect.y - dy, rect.width, rect.height),
	};
};

// A single axial gradient is constant across the other axis. It can use
// the depth-adjusted sampling rate without stretching unrelated content.
const gradientDepth = (
	element: Element,
	style: CSSStyleDeclaration,
	matrix: DOMMatrix,
) => {
	if (
		(!matrix.m13 && !matrix.m23) ||
		matrix.m44 !== 1 ||
		element.hasChildNodes() ||
		!style.backgroundImage.startsWith('linear-gradient(') ||
		splitAtTopLevel(style.backgroundImage, ',').length !== 1 ||
		style.backgroundSize !== 'auto' ||
		style.borderWidth !== '0px' ||
		style.borderRadius !== '0px' ||
		style.boxShadow !== 'none' ||
		style.outlineStyle !== 'none' ||
		style.filter !== 'none' ||
		!/Chrome\/|Chromium\//.test(navigator.userAgent) ||
		hasGeneratedBoxes(element)
	)
		return null;
	const gradient = parseLinearGradient(style.backgroundImage);
	if (!gradient || gradient.angle % 90 !== 0) return null;
	return gradient.angle % 180 === 0 ? matrix.m23 : matrix.m13;
};

export const processNode = async ({
	textMeasurement,
	element,
	context,
	draw,
	drawContent,
	logLevel,
	parentRect,
	internalState,
	rootElement,
	scale,
	waitForPageResponsiveness,
	transformStyleCache,
	isolatedElements,
	splitAcrossPaint,
}: {
	element: HTMLElement | SVGElement;
	context: OffscreenCanvasRenderingContext2D;
	draw: DrawFn;
	drawContent:
		| ((
				args: Parameters<DrawFn>[0] &
					Pick<
						ReturnType<typeof calculateTransforms>,
						'getTextMatrix' | 'getVerticalTextTranslation'
					>,
		  ) => Promise<void>)
		| null;
	logLevel: LogLevel;
	parentRect: DOMRect;
	internalState: InternalState;
	rootElement: HTMLElement | SVGElement;
	scale: number;
	waitForPageResponsiveness: (() => Promise<void>) | null;
	transformStyleCache: TransformStyleCache;
	isolatedElements: WeakSet<Element>;
	splitAcrossPaint: boolean;
	textMeasurement: TextMeasurement | null;
}): Promise<ProcessNodeReturnValue> => {
	const preserve3d = !isolatedElements.has(element) && preserves3d(element);
	using transforms = calculateTransforms({
		textMeasurement,
		element,
		rootElement,
		transformStyleCache,
		isolated: isolatedElements.has(element),
	});

	if (
		textMeasurement &&
		internalState.textAncestorY &&
		transforms.canSnapText(null)
	) {
		textMeasurement.layerTop =
			(textMeasurement.layerTop ?? 0) + internalState.textAncestorY;
	}

	const {
		opacity,
		computedStyle,
		totalMatrix: measuredMatrix,
		dimensions,
		precompositing,
	} = transforms;
	// Each tilted surface has an integer raster grid and a fractional layout
	// cutout. Resolve child offsets against the grid of their owning surface.
	const origin =
		internalState.projectedOrigin?.root === rootElement
			? internalState.projectedOrigin
			: null;
	const inherited = internalState.layoutTranslation;
	// An opacity capture can leave an outer translation in the measured
	// bounds after the translating ancestor has left the transform chain.
	// Rebase the plane and its parent together so the offset survives snapping.
	const alignment =
		origin ??
		(precompositing.needs3DTransformViaWebGL && (inherited.x || inherited.y)
			? {
					root: rootElement,
					includesTranslation: false,
					pendingX: null,
					pendingY: null,
					x: inherited.x,
					y: inherited.y,
				}
			: null);
	const plane =
		scale === 1 && precompositing.needs3DTransformViaWebGL && !preserve3d
			? getTexturePlacement(element, transforms, alignment)
			: null;
	// A solid face can snap to this grid without needing a texture.
	const grid = plane ? alignment : origin;
	const projectedParent = grid
		? new DOMRect(
				parentRect.x - grid.x,
				parentRect.y - grid.y,
				parentRect.width,
				parentRect.height,
			)
		: parentRect;
	const rasterParent = plane ? projectedParent : parentRect;
	const rasterDimensions = plane?.toRaster(dimensions) ?? dimensions;
	const totalMatrix = plane?.matrix ?? measuredMatrix;
	const filterRoot =
		'filter' in CanvasRenderingContext2D.prototype
			? null
			: (transforms.filterRoot ?? internalState.filterRoot);
	if (opacity === 0 && computedStyle.display !== 'contents') {
		return {type: 'skip-children'};
	}

	// Browsers treat the back face as visible when the z component of the
	// plane's transformed normal is negative, which also accounts for perspective.
	if (
		computedStyle.backfaceVisibility === 'hidden' &&
		totalMatrix.inverse().m33 < 0
	) {
		return {type: 'skip-children'};
	}

	// A vertical text run can extend beyond an empty block. Let the content
	// callback measure the run when the collapsed axis permits overflow.
	const canPaintVerticalText =
		drawContent !== null &&
		computedStyle.writingMode !== 'horizontal-tb' &&
		(dimensions.width > 0 || computedStyle.overflowX === 'visible') &&
		(dimensions.height > 0 || computedStyle.overflowY === 'visible');

	// CSS flattens overflowing children into the plane of an empty element.
	if (
		(dimensions.width <= 0 || dimensions.height <= 0) &&
		!canPaintVerticalText &&
		!precompositing.needsIsolation &&
		(preserve3d || !precompositing.needs3DTransformViaWebGL)
	) {
		return {type: 'continue', cleanupAfterChildren: null};
	}

	const hidden = internalState.visibility.has(element)
		? internalState.visibility.get(element) !== 'visible'
		: isHiddenInComposition(element, rootElement, computedStyle);
	const target = internalState.flatProjection;
	if (
		target &&
		target.root === rootElement &&
		element.parentElement === rootElement &&
		!hidden &&
		opacity === 1 &&
		!preserve3d &&
		scale === 1 &&
		isProjectedSolid(element, transforms) &&
		projectsToRect(totalMatrix) &&
		(plane ||
			(!origin &&
				Number.isInteger(dimensions.x) &&
				Number.isInteger(dimensions.y)))
	) {
		// Match the snapped fill of the unpromoted leaf. The fallback
		// above requires integer origins, so rounding each size snaps its far edge.
		const paintBounds = plane
			? rasterDimensions
			: new DOMRect(
					dimensions.x,
					dimensions.y,
					Math.round(dimensions.width),
					Math.round(dimensions.height),
				);
		target.solid = {
			rect: transformDOMRect({
				rect: paintBounds,
				matrix: totalMatrix,
			}),
			color: computedStyle.backgroundColor,
		};
		return {type: 'skip-children'};
	}

	// feFlood can generate opaque pixels from a fully transparent layer.
	// Only WebKit suppresses that output when the entire group is hidden.
	const hiddenFilterSource =
		hidden &&
		!('filter' in CanvasRenderingContext2D.prototype) &&
		precompositing.needsFilterPrecompositing?.includes('url(') &&
		!hasVisibleFilterContent(element, internalState.visibility);
	// A use instance can override visibility inside its inaccessible shadow tree.
	if (hiddenFilterSource && !element.querySelector('use'))
		return {type: 'skip-children'};

	// Non-empty boxes need a separate content pass. Measurement spans draw
	// their glyphs in the box pass itself, which the shadow image replaces.
	const shadowBox =
		computedStyle.boxShadow !== 'none' &&
		// Decorations paint separately from the shadow image. Apply opacity
		// only after both have been drawn into the group.
		(element === rootElement || opacity === 1 || !hasGeneratedBoxes(element)) &&
		(!element.hasChildNodes() ||
			(drawContent !== null && !precompositing.needsPrecompositing)) &&
		scale === 1 &&
		totalMatrix.a === 1 &&
		totalMatrix.d === 1 &&
		totalMatrix.b === 0 &&
		totalMatrix.c === 0 &&
		!precompositing.needs3DTransformViaWebGL &&
		!precompositing.needsMaskImage &&
		!precompositing.needsSvgClip &&
		!precompositing.needsFilterPrecompositing &&
		!precompositing.needsBlendMode
			? await prepareShadowBox({
					ctx: context,
					visibility:
						!hidden &&
						!splitAcrossPaint &&
						totalMatrix.is2D &&
						element.hasChildNodes()
							? internalState.visibility
							: null,
					element,
					style: computedStyle,
					dimensions,
					totalMatrix,
					parentRect,
					// The caller applies group opacity when compositing the layer root.
					opacity: element === rootElement ? 1 : opacity,
				})
			: null;
	if (shadowBox?.includesChild) {
		shadowBox.draw();
		return {type: 'captured-subtree'};
	}

	if (shadowBox) {
		// The isolated image already includes group opacity.
		precompositing.needsPrecompositing = false;
	}

	const rect = new DOMRect(
		rasterDimensions.left - rasterParent.x,
		rasterDimensions.top - rasterParent.y,
		dimensions.width,
		dimensions.height,
	);

	const unfilteredOpacity =
		opacity < 1 &&
		!precompositing.needsMaskImage &&
		!precompositing.needsSvgClip &&
		!precompositing.needsFilterPrecompositing &&
		!precompositing.needsBlendMode;
	const plainOpacity =
		unfilteredOpacity &&
		totalMatrix.a === 1 &&
		totalMatrix.d === 1 &&
		totalMatrix.b === 0 &&
		totalMatrix.c === 0 &&
		totalMatrix.is2D;
	const singleFill =
		plainOpacity && isSingleBackgroundFill(element, computedStyle);
	// Chromium rounds a solid CSS fill like a direct canvas paint. Firefox
	// instead matches the image composite. The inner layer must not apply
	// opacity a second time.
	const userAgent = unfilteredOpacity
		? (element.ownerDocument.defaultView?.navigator.userAgent ?? '')
		: '';
	const canDistributeOpacity =
		plainOpacity &&
		precompositing.needsIsolation &&
		/Chrome\/|Chromium\//.test(userAgent);
	const applyOpacityToFill = canDistributeOpacity && singleFill;
	const applyOpacityToChild =
		canDistributeOpacity &&
		wrapsSingleFill(element, computedStyle, internalState.visibility);

	if (
		precompositing.needsPrecompositing &&
		!applyOpacityToFill &&
		!applyOpacityToChild
	) {
		// A singular 2D transform collapses the whole layer, even when its
		// projected line lies inside the parent canvas.
		if (
			totalMatrix.is2D &&
			totalMatrix.a * totalMatrix.d - totalMatrix.b * totalMatrix.c === 0
		) {
			return {type: 'skip-children'};
		}

		const start = Date.now();

		const needsGroup =
			precompositing.needsBlendMode !== null ||
			precompositing.needsIsolation ||
			precompositing.needsSvgClip !== null ||
			precompositing.needsFilterPrecompositing?.includes('url(') === true;

		// WebKit can omit the canvas filter API when there is no active filter.
		const candidate =
			!hidden &&
			!needsGroup &&
			precompositing.needs3DTransformViaWebGL &&
			preserve3d &&
			opacity === 1 &&
			element instanceof HTMLDivElement &&
			(context.filter ?? 'none') === 'none'
				? generatedPlane(element, computedStyle, dimensions, totalMatrix)
				: null;
		// A nested solid may use a snapped grid without allocating a texture.
		// Cull the same projected bounds that will be painted below.
		const generated = candidate?.radius ? null : candidate;
		const fill =
			generated ??
			(!hidden && ((!needsGroup && context.filter === 'none') || opacity < 1)
				? getProjectedFill(element, transforms, grid)
				: null);
		const snappedFill =
			origin && !plane && !candidate && fill && fill.dimensions !== dimensions
				? fill
				: null;
		// WebKit's native capture still clips these decorations to host visibility.
		const projectedFace =
			candidate && !isWebKit(navigator.userAgent) ? candidate : snappedFill;
		let precomposeRect: DOMRect | null = null;
		if (precompositing.needsMaskImage || precompositing.needsSvgClip) {
			const maskBounds = getPrecomposeRectForMask(element, plane !== null);
			precomposeRect = roundToExpandRect(
				plane?.toRaster(maskBounds) ?? maskBounds,
			);
		}

		if (precompositing.needs3DTransformViaWebGL) {
			// A generated face can project into view while its transparent host
			// remains outside the viewport. Cull against the face in that case.
			const tentativePrecomposeRect =
				projectedFace?.dimensions ??
				getPrecomposeRectFor3DTransform({
					projected: plane !== null,
					filterRoot,
					onlyRoot: preserve3d,
					element,
					parentRect: rasterParent,
					matrix: plane?.measure ?? totalMatrix,
				});
			if (tentativePrecomposeRect) {
				precomposeRect = getWiderRectAndExpand({
					firstRect: precomposeRect,
					secondRect:
						plane?.toRaster(tentativePrecomposeRect) ?? tentativePrecomposeRect,
				});
			} else if (!precompositing.needsFilterPrecompositing) {
				// Only independently projected children can return to the viewport.
				return preserve3d
					? {type: 'continue', cleanupAfterChildren: null}
					: {type: 'skip-children'};
			}
		}

		if (precompositing.needsFilterPrecompositing) {
			const tentativePrecomposeRect = getPrecomposeRectForFilter({
				projected: plane !== null,
				filterRoot,
				element,
				filter: precompositing.needsFilterPrecompositing,
			});

			precomposeRect = roundToExpandRect(
				getWiderRectAndExpand({
					firstRect: precomposeRect,
					secondRect:
						plane?.toRaster(tentativePrecomposeRect) ?? tentativePrecomposeRect,
				}),
			);
		}

		if (needsGroup) {
			// The subtree is measured in layout coordinates. Merge both boxes on
			// the same raster grid before rounding the texture outwards.
			const bounds = getBiggestBoundingClientRect(
				element,
				{
					includePaintOutsets: true,
					scope: plane ? 'projected-subtree' : 'subtree',
					filterRoot,
				},
				precompositing.needsSvgClip !== null || opacity < 1,
			);
			// A plain opacity group is rounded to the parent's device grid by
			// getPrecomposedLayerGeometry. Rounding to layout pixels first can
			// shift the gradient's dither pattern inside a stationary card.
			precomposeRect =
				origin && plainOpacity && !plane && !precomposeRect
					? bounds
					: getWiderRectAndExpand({
							firstRect: precomposeRect,
							secondRect: plane?.toRaster(bounds) ?? bounds,
						});
		}

		if (!precomposeRect) {
			throw new Error('Precompose rect not found');
		}

		if (precomposeRect.width <= 0 || precomposeRect.height <= 0) {
			return {type: 'continue', cleanupAfterChildren: null};
		}

		const visibleRect = transformDOMRect({
			rect: projectedFace?.dimensions ?? precomposeRect,
			matrix: projectedFace?.matrix ?? totalMatrix,
		});
		if (
			!doRectsIntersect(
				visibleRect,
				snappedFill ? projectedParent : rasterParent,
			)
		) {
			return totalMatrix.is2D
				? {type: 'skip-children'}
				: {type: 'continue', cleanupAfterChildren: null};
		}

		// Painting the boxes directly avoids rounding the mask and colors
		// to eight-bit channels independently before they are composited.
		const clip = precompositing.needsSvgClip;
		const insetPaint =
			clip !== null &&
			// Scaled URL clips need the mask layer to preserve fractional layout bounds.
			(typeof clip === 'string' ||
				(scale === 1 && totalMatrix.isIdentity && !element.hasChildNodes())) &&
			!precompositing.needs3DTransformViaWebGL &&
			!precompositing.needsFilterPrecompositing &&
			!precompositing.needsMaskImage &&
			!precompositing.needsBlendMode &&
			opacity === 1
				? getInsetPaint(element, computedStyle)
				: null;
		if (insetPaint && clip !== null && !hidden) {
			// A projected layer with nonuniform or elliptical corners is masked
			// after projection. A uniform circular clip can paint with the plane.
			const maskAfterProjection =
				insetPaint.projected &&
				typeof clip === 'string' &&
				!/round [0-9.]+px\)$/.test(clip);
			// Rebase the projected plane and its mask together. Rasterizing the
			// elliptical corners relative to a cropped layer changes edge coverage.
			// A transform can bring offscreen content back into view, so keep the
			// full local bounds in that case.
			const paintRect =
				maskAfterProjection && totalMatrix.isIdentity
					? parentRect
					: precomposeRect;
			const image = await createSvgClipMask({
				ownerDocument: element.ownerDocument,
				maskRect: dimensions,
				referenceRect: dimensions,
				precomposeRect: paintRect,
				width: Math.ceil(paintRect.width * scale),
				height: Math.ceil(paintRect.height * scale),
				scale,
				resource: maskAfterProjection ? 'none' : clip,
				fill: insetPaint,
			});
			const surface = maskAfterProjection
				? new OffscreenCanvas(image.width, image.height)
				: null;
			context.save();
			try {
				if (surface) {
					const projectionContext = surface.getContext('2d');
					if (!projectionContext)
						throw new Error('Could not create projected inset surface');
					projectionContext.drawImage(image, 0, 0);
					await handleSvgClip({
						filterRoot,
						element,
						resource: clip,
						maskRect: dimensions,
						precomposeRect: paintRect,
						tempContext: projectionContext,
						scale,
					});
				}

				setTransform({ctx: context, transform: totalMatrix, parentRect, scale});
				const left = paintRect.x - parentRect.x;
				const top = paintRect.y - parentRect.y;
				if (
					typeof clip === 'string' ||
					!totalMatrix.isIdentity ||
					!isWebKit(navigator.userAgent) ||
					!drawWebKitClipFill({context, image, left, top})
				) {
					context.drawImage(
						surface ?? image,
						left,
						top,
						image.width / scale,
						image.height / scale,
					);
				}
			} finally {
				if (surface) {
					surface.width = 0;
					surface.height = 0;
				}

				context.restore();
			}

			return {type: 'skip-children'};
		}

		const is3DPrecomposition = precompositing.needs3DTransformViaWebGL;

		if (
			is3DPrecomposition &&
			!needsGroup &&
			!precompositing.needsMaskImage &&
			!precompositing.needsFilterPrecompositing &&
			opacity === 1 &&
			element instanceof HTMLDivElement &&
			!element.hasChildNodes() &&
			!hidden &&
			!hasGeneratedBoxes(element) &&
			drawDepthShear({
				splitAcrossPaint,
				context,
				matrix: totalMatrix,
				rect,
				style: computedStyle,
				scale,
			})
		) {
			return {type: 'skip-children'};
		}

		// Firefox can sample an extra row and column when a projected sibling
		// is textured via WebGL. Constant-depth perspective can also expose
		// the diagonal between triangles without a preserve-3d parent. Paint
		// opaque, pixel-aligned rectangles directly in both cases.
		const solid =
			!candidate &&
			opacity === 1 &&
			!hidden &&
			context.filter === 'none' &&
			/Firefox\//.test(navigator.userAgent) &&
			isProjectedSolid(element, transforms) &&
			totalMatrix.m44 > 0 &&
			!totalMatrix.b &&
			!totalMatrix.c &&
			!totalMatrix.m14 &&
			!totalMatrix.m24 &&
			(totalMatrix.m44 !== 1 || hasPreserve3dParent(element)) &&
			[
				dimensions.left * totalMatrix.a + totalMatrix.e,
				dimensions.right * totalMatrix.a + totalMatrix.e,
				dimensions.top * totalMatrix.d + totalMatrix.f,
				dimensions.bottom * totalMatrix.d + totalMatrix.f,
			].every((edge) =>
				Number.isInteger(Math.fround((edge * scale) / totalMatrix.m44)),
			);
		const direct = candidate?.direct
			? candidate
			: solid
				? {
						matrix: totalMatrix,
						dimensions,
						color: computedStyle.backgroundColor,
					}
				: null;
		if (direct) {
			const {matrix, dimensions: bounds, color} = direct;
			const factor = scale / matrix.m44;
			context.save();
			try {
				context.setTransform(
					matrix.a * factor,
					0,
					0,
					matrix.d * factor,
					matrix.e * factor - parentRect.x * scale,
					matrix.f * factor - parentRect.y * scale,
				);
				context.fillStyle = color;
				context.fillRect(bounds.left, bounds.top, bounds.width, bounds.height);
			} finally {
				context.restore();
			}

			return {type: 'skip-children'};
		}

		if (
			candidate &&
			(candidate.radius || !supportsProjectedGroups(navigator.userAgent)) &&
			scale === 1 &&
			(await drawPaddedPlane(context, candidate, parentRect))
		)
			return {type: 'skip-children'};
		if (
			fill &&
			!generated &&
			origin &&
			fill.in3DGroup &&
			hasHardImageEdges() &&
			projectsToRect(fill.matrix)
		) {
			const face = transformDOMRect({
				rect: fill.dimensions,
				matrix: fill.matrix,
			});
			context.save();
			context.resetTransform();
			context.fillStyle = computedStyle.backgroundColor;
			context.globalAlpha *= opacity;
			context.fillRect(
				(face.x - projectedParent.x) * scale,
				(face.y - projectedParent.y) * scale,
				face.width * scale,
				face.height * scale,
			);
			context.restore();
			return {type: 'skip-children'};
		}

		if (
			fill &&
			(await drawPerspectiveFill({
				panels: null,
				opacity,
				in3DGroup: fill.in3DGroup,
				projectedFill: internalState.projectedFill,
				context,
				dimensions: fill.dimensions,
				matrix: fill.matrix,
				parentRect:
					generated || fill.dimensions === dimensions
						? rasterParent
						: projectedParent,
				scale,
				color: generated?.color ?? computedStyle.backgroundColor,
			}))
		)
			return {type: 'skip-children'};

		const filter = precompositing.needsFilterPrecompositing;
		const filteredGradients =
			filter &&
			!filter.includes('url(') &&
			getLinearLayers(computedStyle) !== null;
		const depth = is3DPrecomposition
			? gradientDepth(element, computedStyle, totalMatrix)
			: null;
		const fullLayer = getPrecomposedLayerGeometry({
			gradientDepth: depth,
			dimensions: rasterDimensions,
			precomposeRect,
			totalMatrix,
			parentRect: rasterParent,
			scale,
			preserveGradientDensity: Boolean(filteredGradients),
			is3DPrecomposition,
		});

		// A distant child can make a stacked gradient group exceed the
		// browser's canvas limit. SVG filter graphs need their full input.
		const clipToParent =
			(filter ? filteredGradients : opacity < 1) &&
			!is3DPrecomposition &&
			!precompositing.needsMaskImage &&
			!precompositing.needsSvgClip &&
			(visibleRect.left < parentRect.left ||
				visibleRect.top < parentRect.top ||
				visibleRect.right > parentRect.right ||
				visibleRect.bottom > parentRect.bottom);
		const layer = clipToParent
			? getVisibleLayerGeometry({
					layer: fullLayer,
					filter,
					totalMatrix,
					// The last device pixel can extend past the CSS cutout at a fractional scale.
					parentRect: new DOMRect(
						parentRect.x,
						parentRect.y,
						context.canvas.width / scale,
						context.canvas.height / scale,
					),
				})
			: fullLayer;
		if (!layer) return {type: 'skip-children'};
		const {
			rect: layerRect,
			scale: layerScale,
			pixelWidth: layerPixelWidth,
			pixelHeight: layerPixelHeight,
		} = layer;

		// Snap glyph baselines relative to the same raster origin as the plane.
		const inheritedY =
			transforms.getTextAncestorY() +
			(plane ? plane.origin.y - (origin?.y ?? 0) : 0);
		// A newly aligned plane already projects the ancestor translations.
		const outer = plane ? {x: 0, y: 0} : transforms.getOuterTranslation(origin);
		// The layer walk stops at this element, so preserve exclusions from
		// scrollers and transforms outside it just as for a text mask.
		const disableTextSnap =
			internalState.disableTextSnap || !transforms.canSnapText(scale > 1);
		// The inner root-only walk no longer sees the host transform.
		const generatedHostMatrix =
			preserve3d && hasGeneratedBoxes(element) ? totalMatrix : null;
		// A transparent wrapper around a single projected face can pass its
		// opacity to the face before edge coverage is rounded to a bitmap.
		const child = element.firstElementChild;
		const generatedOpacity =
			plainOpacity &&
			needsGroup &&
			scale === 1 &&
			totalMatrix.isIdentity &&
			element.childNodes.length === 1 &&
			child instanceof HTMLDivElement &&
			!child.hasChildNodes() &&
			isPlainBox(element, computedStyle) &&
			computedStyle.backgroundColor === 'rgba(0, 0, 0, 0)' &&
			computedStyle.overflow === 'visible' &&
			hasGeneratedBoxes(child) &&
			getComputedStyle(element, '::before').content === 'none' &&
			getComputedStyle(element, '::after').content === 'none'
				? {host: child, value: opacity, applied: false}
				: null;
		const cssFilter =
			filter &&
			!filter.includes('url(') &&
			!('filter' in OffscreenCanvasRenderingContext2D.prototype)
				? filter
				: null;
		// Only a lone child can be moved past the parent's background without
		// changing paint order. Group effects must still see the complete texture.
		const flatProjection: typeof internalState.flatProjection =
			is3DPrecomposition &&
			!preserve3d &&
			!needsGroup &&
			!filter &&
			computedStyle.filter === 'none' &&
			!precompositing.needsMaskImage &&
			!fullLayer.projectedRect &&
			scale === 1 &&
			layerScale === 1 &&
			opacity === 1 &&
			(plane ||
				(!origin &&
					Number.isInteger(dimensions.x) &&
					Number.isInteger(dimensions.y) &&
					computedStyle.translate === 'none' &&
					!hasPreserve3dParent(element))) &&
			child &&
			element.childNodes.length === 1 &&
			projectsToRect(totalMatrix) &&
			computedStyle.overflow === 'visible' &&
			computedStyle.transformStyle === 'flat' &&
			hasPlainBoxPaint(element, computedStyle) &&
			!hasGeneratedBoxes(element) &&
			context.filter === 'none' &&
			context.globalAlpha === 1 &&
			context.globalCompositeOperation === 'source-over' &&
			/Chrome\/|Chromium\//.test(navigator.userAgent) &&
			!hasHardImageEdges()
				? {root: element, solid: null}
				: null;
		// Even when the cutout is integral, software rasterization needs the
		// same face path on both sides of an animated layout pixel boundary.
		const softwareOrigin: ProjectedOrigin | null =
			!plane &&
			!origin &&
			is3DPrecomposition &&
			!preserve3d &&
			scale === 1 &&
			layerScale === 1 &&
			child &&
			projectsToRect(totalMatrix) &&
			Number.isInteger(dimensions.x) &&
			Number.isInteger(dimensions.y) &&
			!hasPreserve3dParent(element) &&
			/Chrome\/|Chromium\//.test(navigator.userAgent) &&
			hasHardImageEdges()
				? {
						root: element,
						includesTranslation: true,
						x: 0,
						y: 0,
						pendingX: null,
						pendingY: null,
					}
				: null;
		const tempContext = await createLayer({
			cssFilterSurface: cssFilter !== null,
			transparent: true,
			cutout: plane?.toLayout(layerRect) ?? layerRect,
			element,
			logLevel,
			internalState:
				filterRoot !== internalState.filterRoot ||
				softwareOrigin ||
				flatProjection ||
				internalState.flatProjection ||
				generatedOpacity ||
				generatedHostMatrix ||
				!internalState.layoutTranslation.scrollRoot ||
				outer.x ||
				outer.y ||
				plane ||
				origin ||
				inheritedY ||
				(disableTextSnap && !internalState.disableTextSnap)
					? {
							...internalState,
							filterRoot,
							disableTextSnap,
							flatProjection,
							generatedHostMatrix,
							generatedOpacity,
							layoutTranslation: {
								scrollRoot:
									internalState.layoutTranslation.scrollRoot ?? rootElement,
								x: plane ? 0 : inherited.x + outer.x,
								y: plane ? 0 : inherited.y + outer.y,
							},
							// Intermediate layers keep the parent grid when their
							// capture is aligned with the enclosing raster.
							projectedOrigin:
								plane?.origin ??
								softwareOrigin ??
								(origin
									? rebaseProjectedOrigin(element, layerRect, origin)
									: null),
							textAncestorY: internalState.textAncestorY + inheritedY,
						}
					: internalState,
			scale: layerScale,
			onlyBackgroundClipText: false,
			waitForPageResponsiveness,
			onlyRoot: preserve3d,
		});
		if (waitForPageResponsiveness !== null) {
			await waitForPageResponsiveness();
		}

		// The serializer resolves the template's visibility variables while
		// creating the layer. Even a transparent visible instance can enable feFlood.
		if (
			hiddenFilterSource &&
			!Array.from(element.querySelectorAll('use')).some((use) =>
				internalState.visibility.visibleInstances.has(use),
			)
		)
			return {type: 'skip-children'};

		let drawable: OffscreenCanvas | null = tempContext.canvas;

		const rectAfterTransforms = roundToExpandRect(
			scaleRect({
				scale,
				rect: getNarrowerRect({
					firstRect: visibleRect,
					secondRect: rasterParent,
				}),
			}),
		);

		// Resolve filter coordinates in the layer's local raster before projection.
		// The plane's sampling density can differ from the export scale.
		const svgFilterInput = filter?.includes('url(')
			? {
					source: drawable,
					scale: layerScale * getSvgFilterZoom(element),
					sourceRect: new DOMRect(
						(dimensions.left - layerRect.left) * layerScale,
						(dimensions.top - layerRect.top) * layerScale,
						dimensions.width * layerScale,
						dimensions.height * layerScale,
					),
					filter,
					ownerDocument: element.ownerDocument,
				}
			: null;
		const useImage =
			svgFilterInput !== null &&
			!('filter' in CanvasRenderingContext2D.prototype);
		using canvasLayer =
			svgFilterInput && !useImage
				? applySvgFilterToPrecomposedCanvas(svgFilterInput)
				: null;
		const paintedFilter =
			useImage &&
			(await drawSvgFilterImage({
				...svgFilterInput,
				context: tempContext,
				origin: getFilterOrigin(dimensions, filterRoot),
				signal: internalState.rasterImageLoaderState.signal,
			}));
		const svgFilteredLayer = Boolean(canvasLayer || paintedFilter);
		if (paintedFilter || svgFilterSurfaces.has(tempContext.canvas))
			svgFilterSurfaces.add(context.canvas);
		if (canvasLayer) {
			tempContext.save();
			tempContext.resetTransform();
			tempContext.globalAlpha = 1;
			tempContext.globalCompositeOperation = 'copy';
			tempContext.drawImage(
				canvasLayer.canvas,
				-canvasLayer.sourceX,
				-canvasLayer.sourceY,
			);
			tempContext.restore();
		}

		if (cssFilter) {
			await drawCssFilterImage({
				context: tempContext,
				filter: scaleFilterLengths(cssFilter, layerScale),
				ownerDocument: element.ownerDocument,
				signal: internalState.rasterImageLoaderState.signal,
			});
		} else if (precompositing.needsFilterPrecompositing && !svgFilteredLayer) {
			tempContext.save();
			tempContext.resetTransform();
			tempContext.globalAlpha = 1;
			tempContext.globalCompositeOperation = 'copy';
			applyFilterToDrawOperation({
				computedStyle,
				context: tempContext,
				filter: scaleFilterLengths(
					precompositing.needsFilterPrecompositing,
					layerScale,
				),
				drawFn: () => tempContext.drawImage(tempContext.canvas, 0, 0),
			});
			tempContext.restore();
		}

		if (precompositing.needsSvgClip) {
			await handleSvgClip({
				filterRoot,
				element,
				resource: precompositing.needsSvgClip,
				maskRect: rasterDimensions,
				precomposeRect: layerRect,
				tempContext,
				scale: layerScale,
			});
		}

		if (precompositing.needsMaskImage) {
			await handleMask({
				solidFill:
					!hidden &&
					!splitAcrossPaint &&
					!is3DPrecomposition &&
					!precompositing.needsFilterPrecompositing &&
					!precompositing.needsSvgClip &&
					!precompositing.needsBlendMode &&
					computedStyle.filter === 'none' &&
					isSingleBackgroundFill(element, computedStyle)
						? computedStyle.backgroundColor
						: null,
				parentCanvas: context.canvas,
				parentRect,
				maskImageInfo: precompositing.needsMaskImage,
				maskRect: rasterDimensions,
				precomposeRect: layerRect,
				tempContext,
				scale: layerScale,
				internalState,
			});
			if (waitForPageResponsiveness !== null) {
				await waitForPageResponsiveness();
			}
		}

		// A viewport-filling plane captured at projected density only needs a translation.
		if (is3DPrecomposition && !fullLayer.projectedRect) {
			const t = handle3dTransform({
				matrix: totalMatrix,
				sourceRect: layerRect,
				tempCanvas: drawable,
				rectAfterTransforms,
				internalState,
				scale,
			});
			if (t) {
				drawable = t;
			}

			if (waitForPageResponsiveness !== null) {
				await waitForPageResponsiveness();
			}
		}

		const previousTransform = context.getTransform();

		if (is3DPrecomposition) {
			context.setTransform(new DOMMatrix());
		} else {
			// Preserve 2D rotation and skew instead of stretching the layer into
			// the axis-aligned bounds of its transformed corners.
			setTransform({
				ctx: context,
				transform: totalMatrix,
				parentRect,
				scale,
			});
		}

		const destinationRect = is3DPrecomposition
			? (fullLayer.projectedRect ?? rectAfterTransforms)
			: layer.drawRect;
		const parentOffsetScale = is3DPrecomposition ? scale : 1;

		const drawPrecomposedCanvas = () => {
			const left = destinationRect.left - rasterParent.x * parentOffsetScale;
			const top = destinationRect.top - rasterParent.y * parentOffsetScale;
			// Projected groups are already in device pixels. Match Chromium's
			// group rounding once, after projecting the overlapping children.
			if (
				is3DPrecomposition &&
				unfilteredOpacity &&
				element.childElementCount > 0 &&
				!fullLayer.projectedRect &&
				/Chrome\/|Chromium\//.test(userAgent) &&
				destinationRect.width === drawable.width &&
				destinationRect.height === drawable.height &&
				drawOpacityGroup(context, drawable, {
					left,
					top,
					scale: 1,
					generated: false,
					projection: totalMatrix,
				})
			)
				return;

			if (
				plainOpacity &&
				needsGroup &&
				// Direct text needs the same group rounding as text inside a span.
				(element.childElementCount > 0 ||
					element.textContent?.trim() ||
					hasGeneratedBoxes(element)) &&
				/Chrome\/|Chromium\//.test(userAgent) &&
				(scale === 1 ||
					(scale > 1 &&
						(computedStyle.backgroundClip.includes('text') ||
							inheritedY !== 0 ||
							element.childElementCount === 0) &&
						totalMatrix.isIdentity)) &&
				destinationRect.width * scale === drawable.width &&
				destinationRect.height * scale === drawable.height &&
				layerPixelWidth === drawable.width &&
				layerPixelHeight === drawable.height &&
				drawOpacityGroup(context, drawable, {
					left,
					top,
					scale,
					// A generated decoration without a shadow shares the host's layer.
					// Software Chrome also rounds this composite like a pattern fill.
					generated:
						computedStyle.boxShadow === 'none' && hasGeneratedBoxes(element),
					projection: null,
				})
			)
				return;
			if (
				(singleFill ||
					(plainOpacity &&
						needsGroup &&
						svgFilterSurfaces.has(tempContext.canvas))) &&
				layerPixelWidth === drawable.width &&
				layerPixelHeight === drawable.height &&
				drawWebKitOpacityFill(userAgent, {
					drawable,
					context,
					fitted: {
						left,
						top,
						width: destinationRect.width,
						height: destinationRect.height,
					},
				})
			)
				return;
			context.drawImage(
				drawable,
				0,
				0,
				layerPixelWidth ?? drawable.width,
				layerPixelHeight ?? drawable.height,
				left,
				top,
				destinationRect.width,
				destinationRect.height,
			);
		};

		const previousCompositeOperation = context.globalCompositeOperation;
		if (precompositing.needsBlendMode !== null) {
			context.globalCompositeOperation = precompositing.needsBlendMode;
		}

		const finishOpacity =
			needsGroup || is3DPrecomposition
				? setOpacity({
						ctx: context,
						opacity: generatedOpacity?.applied ? 1 : opacity,
					})
				: () => {};

		// Chrome samples an explicitly scaled layer with finer interpolation
		// than a layer enlarged by perspective division at the same zoom.
		// Software Chrome uses the lower-precision sampler for depth shear.
		if (
			fullLayer.projectedRect &&
			totalMatrix.m44 === 1 &&
			!(depth && hasHardImageEdges())
		) {
			const quality = context.imageSmoothingQuality;
			try {
				context.imageSmoothingQuality = 'medium';
				drawPrecomposedCanvas();
			} finally {
				context.imageSmoothingQuality = quality;
			}
		} else {
			drawPrecomposedCanvas();
		}

		if (flatProjection?.solid) {
			const {rect: face, color} = flatProjection.solid;
			const box = transformDOMRect({rect: face, matrix: totalMatrix});
			const x = box.x - rasterParent.x;
			const y = box.y - rasterParent.y;
			if (
				!(await internalState.projectedFill.draw(context, [
					{
						color,
						opacity: 1,
						sampleThinStrip: false,
						dimensions: new DOMRect(0, 0, box.width, box.height),
						matrix: new DOMMatrix().translate(x, y),
					},
				]))
			) {
				context.save();
				context.fillStyle = color;
				context.fillRect(x, y, box.width, box.height);
				context.restore();
			}
		}

		finishOpacity();
		context.globalCompositeOperation = previousCompositeOperation;
		context.setTransform(previousTransform);
		if (waitForPageResponsiveness !== null) {
			await waitForPageResponsiveness();
		}

		Internals.Log.trace(
			{
				logLevel,
				tag: '@remotion/web-renderer',
			},
			`Precomposed element - canvas size: ${layerRect.width}x${layerRect.height} - compose: ${Date.now() - start}ms - helper canvas: ${drawable.width}x${drawable.height}`,
		);
		internalState.addPrecompose({
			canvasWidth: layerRect.width,
			canvasHeight: layerRect.height,
		});

		return preserve3d
			? {type: 'continue', cleanupAfterChildren: null}
			: {type: 'skip-children'};
	}

	// Snap both edges independently, just as for layout boxes. Transformed
	// fills and scaled exports can have fractional device-pixel coverage.
	if (
		(singleFill ||
			(context.globalAlpha < 1 &&
				isSingleBackgroundFill(element, computedStyle))) &&
		!transforms.hasCssTransform &&
		scale === 1 &&
		![rect.x, rect.y, rect.width, rect.height].every(Number.isInteger) &&
		// Chromium snaps the solid once in drawBackground, after restoring
		// scroll offsets. Keep its original measured edges until then.
		!/Chrome\/|Chromium\//.test(
			element.ownerDocument.defaultView?.navigator.userAgent ?? '',
		) &&
		!hasTranslatedBounds(element, null)
	) {
		rect.width = Math.round(rect.right) - Math.round(rect.left);
		rect.height = Math.round(rect.bottom) - Math.round(rect.top);
		rect.x = Math.round(rect.x);
		rect.y = Math.round(rect.y);
	}

	// A flat solid in an accelerated preserve-3d group is still a compositor
	// quad. Truncate opacity to a byte just as for its tilted siblings.
	const fillOpacity =
		applyOpacityToFill &&
		computedStyle.backgroundColor.startsWith('rgb(') &&
		hasPreserve3dParent(element) &&
		supportsProjectedGroups(userAgent) &&
		!hasHardImageEdges()
			? Math.floor(opacity * 255) / 255
			: opacity;
	using _fillOpacity = applyOpacityToFill
		? {[Symbol.dispose]: setOpacity({ctx: context, opacity: fillOpacity})}
		: null;
	const {cleanupAfterChildren} = await drawElement({
		shadowBox: shadowBox?.draw ?? null,
		rect,
		computedStyle,
		context,
		draw,
		drawContent: drawContent
			? (args) =>
					drawContent({
						...args,
						getTextMatrix: () => transforms.getTextMatrix(origin),
						getVerticalTextTranslation: transforms.getVerticalTextTranslation,
					})
			: null,
		totalMatrix,
		hasCssTransform: transforms.hasCssTransform,
		snapGradientBox: (box) =>
			transforms.snapGradientBox(
				box,
				projectedParent,
				internalState.layoutTranslation,
				origin,
			),
		parentRect,
		logLevel,
		element,
		// A background text mask starts a nested transform walk at this
		// element. Its own scroll moves the glyphs as well as ancestor scroll.
		internalState: computedStyle.backgroundClip.includes('text')
			? {
					...internalState,
					disableTextSnap:
						internalState.disableTextSnap ||
						hasOwnFractionalScroll(element) ||
						!transforms.canSnapText(scale > 1),
					textAncestorY:
						internalState.textAncestorY + transforms.getTextAncestorY(),
				}
			: internalState,
		scale,
		hidden,
	});

	if (applyOpacityToChild) {
		const restore = setOpacity({ctx: context, opacity});
		return {
			type: 'continue',
			cleanupAfterChildren: () => {
				restore();
				cleanupAfterChildren?.();
			},
		};
	}

	// A leaf has no children to visit. Unwind overflow clips first, since
	// their saved canvas state includes the reduced globalAlpha.
	if (applyOpacityToFill) {
		cleanupAfterChildren?.();
		return {type: 'skip-children'};
	}

	if (
		element instanceof HTMLCanvasElement &&
		(element as HTMLCanvasElement & {layoutSubtree?: boolean}).layoutSubtree ===
			true
	) {
		cleanupAfterChildren?.();
		return {type: 'skip-children'};
	}

	return {type: 'continue', cleanupAfterChildren};
};
