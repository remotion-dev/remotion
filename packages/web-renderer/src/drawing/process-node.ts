import {Internals, type LogLevel} from 'remotion';
import {getBiggestBoundingClientRect} from '../get-biggest-bounding-client-rect';
import type {InternalState} from '../internal-state';
import {createLayer} from '../take-screenshot';
import {
	calculateTransforms,
	hasOwnFractionalScroll,
	type TextMeasurement,
	type TransformStyleCache,
} from './calculate-transforms';
import {
	getNarrowerRect,
	getWiderRectAndExpand,
} from './clamp-rect-to-parent-bounds';
import {setClipPath} from './clip-path';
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
	boundFilterRaster,
	getFilterStrips,
	getPrecomposedLayerGeometry,
	MAX_LAYER_SIZE,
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
	isCanvasFilterGroup,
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
	isPlainBox,
	wrapsSingleFill,
	setOpacity,
} from './opacity';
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

// Depth partitioning and painting must use the same plane. Otherwise
// the split can cut through the wrong card after snapping a layer origin.
export const getProjectedFill = (
	element: HTMLElement | SVGElement,
	transforms: ReturnType<typeof calculateTransforms>,
) => {
	if (!isProjectedSolid(element, transforms)) return null;
	const {totalMatrix, opacity} = transforms;
	const agent = element.ownerDocument.defaultView?.navigator.userAgent ?? '';
	if (!/Chrome\/|Chromium\//.test(agent)) return null;
	const in3DGroup = hasPreserve3dParent(element);
	if (in3DGroup && !supportsProjectedGroups(agent)) return null;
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

	const geometry = transforms.getProjectedFillGeometry();
	if (opacity !== 1) {
		// drawPerspectiveFill rejects a face crossing the camera plane. Use
		// the texture pass's unsnapped geometry for depth splitting too.
		// The minimum w is at a corner since w is affine on this rectangle.
		const {matrix, dimensions} = geometry;
		const x = matrix.m14 < 0 ? dimensions.right : dimensions.left;
		const y = matrix.m24 < 0 ? dimensions.bottom : dimensions.top;
		if (matrix.transformPoint({x, y}).w <= 0) return null;
	}

	return {in3DGroup, ...geometry};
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
		filterHandled: internalState.filteredLayer === element,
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

	const {opacity, computedStyle, totalMatrix, dimensions, precompositing} =
		transforms;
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
		(!precompositing.needsFilterPrecompositing ||
			// CSS opacity filters leave the shadow bounds unchanged. Let
			// Chromium composite the complete box before quantizing its alpha.
			(/^opacity\([\d.e+-]+\)$/.test(
				precompositing.needsFilterPrecompositing,
			) &&
				opacity === 1 &&
				!element.hasChildNodes() &&
				!hasGeneratedBoxes(element))) &&
		!precompositing.needsBlendMode
			? await prepareShadowBox({
					ctx: context,
					filter: precompositing.needsFilterPrecompositing,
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
		dimensions.left - parentRect.x,
		dimensions.top - parentRect.y,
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
	const userAgent =
		unfilteredOpacity || precompositing.needsFilterPrecompositing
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
		// WebKit's native capture still clips these decorations to host visibility.
		const projectedFace =
			candidate && !isWebKit(navigator.userAgent) ? candidate : null;
		let precomposeRect: DOMRect | null = null;
		if (precompositing.needsMaskImage || precompositing.needsSvgClip) {
			precomposeRect = roundToExpandRect(getPrecomposeRectForMask(element));
		}

		if (precompositing.needs3DTransformViaWebGL) {
			// A generated face can project into view while its transparent host
			// remains outside the viewport. Cull against the face in that case.
			const tentativePrecomposeRect =
				projectedFace?.dimensions ??
				getPrecomposeRectFor3DTransform({
					filterRoot,
					onlyRoot: preserve3d,
					element,
					parentRect,
					matrix: totalMatrix,
				});
			if (tentativePrecomposeRect) {
				precomposeRect = roundToExpandRect(
					getWiderRectAndExpand({
						firstRect: precomposeRect,
						secondRect: tentativePrecomposeRect,
					}),
				);
			} else if (!precompositing.needsFilterPrecompositing) {
				// Only independently projected children can return to the viewport.
				return preserve3d
					? {type: 'continue', cleanupAfterChildren: null}
					: {type: 'skip-children'};
			}
		}

		if (precompositing.needsFilterPrecompositing) {
			// Computed filter lengths are unzoomed. Use the same layout
			// coordinates for bounds and drawing before applying export scale.
			if (precompositing.needsFilterPrecompositing.includes('px')) {
				precompositing.needsFilterPrecompositing = scaleFilterLengths(
					precompositing.needsFilterPrecompositing,
					element.currentCSSZoom ?? 1,
				);
			}

			const tentativePrecomposeRect = getPrecomposeRectForFilter({
				filterRoot,
				element,
				filter: precompositing.needsFilterPrecompositing,
				omitShadow:
					!('filter' in OffscreenCanvasRenderingContext2D.prototype) &&
					totalMatrix.is2D
						? (shadowRect) => {
								if (
									doRectsIntersect(
										transformDOMRect({rect: shadowRect, matrix: totalMatrix}),
										parentRect,
									)
								)
									return false;
								// Keep the containing block for the inner walk.
								precompositing.needsFilterPrecompositing = 'opacity(1)';
								return true;
							}
						: null,
			});

			precomposeRect = roundToExpandRect(
				getWiderRectAndExpand({
					firstRect: precomposeRect,
					secondRect: tentativePrecomposeRect,
				}),
			);
		}

		if (needsGroup) {
			precomposeRect = roundToExpandRect(
				getWiderRectAndExpand({
					firstRect: precomposeRect,
					secondRect: getBiggestBoundingClientRect(
						element,
						{includePaintOutsets: true, scope: 'subtree', filterRoot},
						precompositing.needsSvgClip !== null || opacity < 1
							? true
							: 'zoomed',
					),
				}),
			);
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
		if (!doRectsIntersect(visibleRect, parentRect)) {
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
				zoom: null,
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
		// A rounded plane that could not be rasterized still needs its CSS corners.
		const generated = candidate?.radius ? null : candidate;
		const fill =
			generated ??
			(!hidden && ((!needsGroup && context.filter === 'none') || opacity < 1)
				? getProjectedFill(element, transforms)
				: null);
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
				parentRect,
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
		const canvasGroup = filter && isCanvasFilterGroup(element, filter);
		const fullLayer = getPrecomposedLayerGeometry({
			dimensions,
			precomposeRect,
			totalMatrix,
			parentRect,
			scale,
			// A stretched filter surface can soften hard edges between children
			// in the same way as hard stops in a gradient.
			preserveGradientDensity: Boolean(filteredGradients || canvasGroup),
			is3DPrecomposition,
		});

		// Keep only the viewport and filter halo for large layers. SVG
		// filter graphs can sample outside this region and need their full input.
		// Zoomed descendants can enlarge an unzoomed group's filter bounds.
		// Crop against the parent canvas after including their visible ink.
		const spatialFilter =
			(filter?.includes('blur(') || filter?.includes('drop-shadow(')) &&
			!filter.includes('url(') &&
			((element.currentCSSZoom ?? 1) !== 1 || element.childElementCount > 0);
		const boundedFilter = spatialFilter || canvasGroup;
		const clipToParent =
			// Crop the capture only. handleMask positions its tiles against
			// the original element dimensions, independent of the layer rect.
			!filter?.includes('url(') &&
			(filteredGradients ||
				boundedFilter ||
				opacity < 1 ||
				precompositing.needsMaskImage ||
				needsGroup) &&
			!is3DPrecomposition &&
			// Moving the capture origin changes WebKit's antialiasing on URL clips.
			// Keep small masks on their original grid. For oversized surfaces,
			// crop only the bitmap and retain the reference box in handleSvgClip.
			(!precompositing.needsSvgClip ||
				(typeof precompositing.needsSvgClip === 'string'
					? boundedFilter
					: Math.max(fullLayer.rect.width, fullLayer.rect.height) *
							fullLayer.scale >
						MAX_LAYER_SIZE)) &&
			(visibleRect.left < parentRect.left ||
				visibleRect.top < parentRect.top ||
				visibleRect.right > parentRect.right ||
				visibleRect.bottom > parentRect.bottom);
		// The last device pixel can extend past the CSS cutout at a fractional scale.
		const destination = new DOMRect(
			parentRect.x,
			parentRect.y,
			context.canvas.width / scale,
			context.canvas.height / scale,
		);
		const visibleLayer = clipToParent
			? getVisibleLayerGeometry({
					element,
					layer: fullLayer,
					filter,
					totalMatrix,
					parentRect: destination,
				})
			: fullLayer;
		if (!visibleLayer) return {type: 'skip-children'};
		const strips =
			filter &&
			!filter.includes('url(') &&
			!is3DPrecomposition &&
			!precompositing.needsMaskImage &&
			!precompositing.needsSvgClip
				? getFilterStrips({
						destination,
						layer: visibleLayer,
						dimensions,
						matrix: totalMatrix,
						outputScale: scale,
						filter,
					})
				: null;
		const layer = strips
			? {
					...visibleLayer,
					rect: strips.rect,
					drawRect: strips.drawRect,
					scale: strips.scale,
					pixelWidth: strips.pixelWidth,
					pixelHeight: strips.pixelHeight,
				}
			: boundedFilter && !is3DPrecomposition
				? boundFilterRaster(visibleLayer, totalMatrix, scale, context.canvas)
				: visibleLayer;
		const {
			rect: layerRect,
			scale: layerScale,
			pixelWidth: layerPixelWidth,
			pixelHeight: layerPixelHeight,
		} = layer;

		const inheritedY = transforms.getTextAncestorY();
		const outer = transforms.getOuterTranslation();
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
		const applyCssFilter = async (
			sourceContext: OffscreenCanvasRenderingContext2D,
		) => {
			if (cssFilter) {
				await drawCssFilterImage({
					context: sourceContext,
					filter: scaleFilterLengths(cssFilter, layerScale),
					ownerDocument: element.ownerDocument,
					signal: internalState.rasterImageLoaderState.signal,
				});
			} else if (precompositing.needsFilterPrecompositing) {
				sourceContext.save();
				sourceContext.resetTransform();
				sourceContext.globalAlpha = 1;
				sourceContext.globalCompositeOperation = 'copy';
				applyFilterToDrawOperation({
					computedStyle,
					context: sourceContext,
					filter: scaleFilterLengths(
						precompositing.needsFilterPrecompositing,
						layerScale,
					),
					drawFn: () => sourceContext.drawImage(sourceContext.canvas, 0, 0),
				});
				sourceContext.restore();
			}
		};

		const capture = async (cutout: DOMRect) => {
			internalState.rasterImageLoaderState.signal?.throwIfAborted();
			const sourceContext = await createLayer({
				cssFilterSurface: cssFilter !== null,
				transparent: true,
				cutout,
				element,
				logLevel,
				internalState:
					filter ||
					filterRoot !== internalState.filterRoot ||
					generatedOpacity ||
					generatedHostMatrix ||
					!internalState.layoutTranslation.scrollRoot ||
					outer.x ||
					outer.y ||
					inheritedY ||
					(disableTextSnap && !internalState.disableTextSnap)
						? {
								...internalState,
								filterRoot,
								disableTextSnap,
								generatedHostMatrix,
								// Floats outside this paint layer can still affect its line breaks.
								layoutRoot: internalState.layoutRoot ?? rootElement,
								filteredLayer: filter ? element : null,
								// SVG roots can retain a stylesheet clip on the source canvas.
								// Only skip clips reapplied to the completed filter layer.
								promotedClip:
									filter && precompositing.needsSvgClip ? element : null,
								generatedOpacity,
								layoutTranslation: {
									scrollRoot:
										internalState.layoutTranslation.scrollRoot ?? rootElement,
									x: internalState.layoutTranslation.x + outer.x,
									y: internalState.layoutTranslation.y + outer.y,
								},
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

			if (strips) await applyCssFilter(sourceContext);
			return sourceContext;
		};

		const tempContext = strips
			? await strips.capture(capture)
			: await capture(layerRect);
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
					secondRect: parentRect,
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

		// Chromium rounds filtered border and text coverage against the backdrop.
		// An intermediate opacity surface rounds channel values twice.
		const finalOpacity =
			filter &&
			computedStyle.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
			!strips &&
			!svgFilteredLayer &&
			!is3DPrecomposition &&
			opacity === 1 &&
			totalMatrix.isIdentity &&
			element instanceof HTMLElement &&
			!element.childElementCount &&
			computedStyle.backgroundImage === 'none' &&
			!precompositing.needsSvgClip &&
			!precompositing.needsMaskImage &&
			!precompositing.needsBlendMode &&
			/Chrome\/|Chromium\//.test(userAgent)
				? /^opacity\(([\d.e+-]+)\)$/.exec(filter)
				: null;
		if (!strips && !svgFilteredLayer && filter && !finalOpacity)
			await applyCssFilter(tempContext);

		// A flat, percentage-based clip can use the destination canvas after
		// filtering. Keep projected geometry and CSS lengths in the native
		// mask, where zoom and fractional offsets are part of the layout.
		const canvasClip =
			!is3DPrecomposition &&
			filter &&
			typeof clip === 'string' &&
			// A geometry-box suffix changes the reference rectangle. Only
			// standalone shapes can be parsed by the destination canvas.
			clip.endsWith(')') &&
			!clip.includes('round') &&
			!clip.includes('px') &&
			// Path coordinates are unitless but still need the mask's CSS zoom.
			!clip.startsWith('path(') &&
			!isWebKit(navigator.userAgent)
				? clip
				: null;
		if (precompositing.needsSvgClip && !canvasClip) {
			await handleSvgClip({
				filterRoot,
				element,
				resource: precompositing.needsSvgClip,
				maskRect: dimensions,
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
				maskRect: dimensions,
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
			const left = destinationRect.left - parentRect.x * parentOffsetScale;
			const top = destinationRect.top - parentRect.y * parentOffsetScale;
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
				(finalOpacity ||
					(plainOpacity &&
						needsGroup &&
						// Direct text needs the same group rounding as text inside a span.
						(element.childElementCount > 0 ||
							element.textContent?.trim() ||
							hasGeneratedBoxes(element)))) &&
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

		// A dependent SVG clip that could not be isolated still clips the source.
		// Keep its outer canvas path active when compositing the filter halo too.
		const destinationClip =
			canvasClip ??
			(filter &&
			!clip &&
			!is3DPrecomposition &&
			element instanceof SVGSVGElement &&
			computedStyle.clipPath.startsWith('url(')
				? computedStyle.clipPath
				: null);
		const finishClip = destinationClip
			? setClipPath({
					ctx: context,
					element,
					clipPath: destinationClip,
					rect: new DOMRect(
						dimensions.left - parentRect.left,
						dimensions.top - parentRect.top,
						dimensions.width,
						dimensions.height,
					),
				})
			: null;
		const previousCompositeOperation = context.globalCompositeOperation;
		if (precompositing.needsBlendMode !== null) {
			context.globalCompositeOperation = precompositing.needsBlendMode;
		}

		const finishOpacity =
			needsGroup || is3DPrecomposition || finalOpacity
				? setOpacity({
						ctx: context,
						opacity: finalOpacity
							? Number(finalOpacity[1])
							: generatedOpacity?.applied
								? 1
								: opacity,
					})
				: () => {};

		// Chrome samples an explicitly scaled layer with finer interpolation
		// than a layer enlarged by perspective division at the same zoom.
		if (fullLayer.projectedRect && totalMatrix.m44 === 1) {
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

		finishOpacity();
		finishClip?.();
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
						getTextMatrix: transforms.getTextMatrix,
						getVerticalTextTranslation: transforms.getVerticalTextTranslation,
					})
			: null,
		totalMatrix,
		hasCssTransform: transforms.hasCssTransform,
		snapGradientBox: (box) =>
			transforms.snapGradientBox(
				box,
				parentRect,
				internalState.layoutTranslation,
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
