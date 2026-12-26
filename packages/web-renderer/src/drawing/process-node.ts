import {Internals, type LogLevel} from 'remotion';
import {getBiggestBoundingClientRect} from '../get-biggest-bounding-client-rect';
import type {InternalState} from '../internal-state';
import {createLayer} from '../take-screenshot';
import {scalePixelLengths, splitAtTopLevel} from './background-image-rect';
import {calculateObjectFit} from './calculate-object-fit';
import {
	calculateTransforms,
	type ProjectedOrigin,
	type TextMeasurement,
	type TransformStyleCache,
} from './calculate-transforms';
import {
	drawZoomedOpacityGroup,
	getCanvasZoom,
	groupsRotatedCanvas,
	hasMatchingCanvasClip,
} from './canvas-zoom';
import {
	getNarrowerRect,
	getWiderRectAndExpand,
} from './clamp-rect-to-parent-bounds';
import {getInsetRect, parseClipPath, setClipPath} from './clip-path';
import {drawCssFilterImage} from './css-filter-image';
import {doRectsIntersect} from './do-rects-intersect';
import {drawBackdropBlur} from './draw-backdrop-filter';
import {drawDepthShear} from './draw-depth-shear';
import {canSnapCover, drawDomElement, isSvgImage} from './draw-dom-element';
import {drawElement, prepareShadowBox} from './draw-element';
import {drawPerspectiveFill} from './draw-perspective-fill';
import type {DrawFn} from './drawn-fn';
import {getFilterOrigin, getSvgFilterZoom} from './filter-coordinates';
import {hasPixelAlignedShadow} from './filter-outsets';
import {hasGeneratedBoxes} from './generated-boxes';
import {generatedPlane, drawPaddedPlane} from './generated-plane';
import {
	boundFilterRaster,
	getFilterStrips,
	getPrecomposedLayerGeometry,
	getVisibleLayerGeometry,
	MAX_LAYER_SIZE,
} from './get-precomposed-layer-geometry';
import {getProjectedCanvas} from './get-projected-canvas';
import {
	getPrecomposeRectFor3DTransform,
	handle3dTransform,
} from './handle-3d-transform';
import {
	applyFilterToDrawOperation,
	applySvgFilterToPrecomposedCanvas,
	scaleFilterLengths,
	getFilterRects,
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
	hasPlainBoxPaint,
	isPlainBox,
	wrapsSingleFill,
	setOpacity,
} from './opacity';
import {parseLinearGradient} from './parse-linear-gradient';
import {projectedShadow, shadowSourceScale} from './projected-shadow';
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

// Chromium may reserve outline padding even with outline-style: none.
// Keep the full layer if any paint (including glyph overhang) reaches it.
const hasEmptyOutlinePadding = (
	canvas: OffscreenCanvas,
	{width, height}: DOMRect,
	padding: number,
) => {
	if (
		canvas.width !== width + 2 * padding ||
		canvas.height !== height + 2 * padding
	)
		return false;
	if (!padding) return true;
	// Fold all four strips onto one narrow surface. With source-over, any
	// nontransparent pixel survives, and we only have to read back once.
	const size = Math.max(canvas.width, height);
	const strip = new OffscreenCanvas(size, padding);
	const ctx = strip.getContext('2d');
	if (!ctx) return false;
	try {
		ctx.drawImage(canvas, 0, 0);
		ctx.drawImage(canvas, 0, -height - padding);
		ctx.setTransform(0, 1, 1, 0, 0, 0);
		ctx.drawImage(canvas, 0, -padding);
		ctx.drawImage(canvas, -width - padding, -padding);
		const {data} = ctx.getImageData(0, 0, size, padding);
		for (let i = 3; i < data.length; i += 4) if (data[i]) return false;
		return true;
	} catch (err) {
		if (err instanceof DOMException && err.name === 'SecurityError')
			return false;
		throw err;
	} finally {
		strip.width = 0;
	}
};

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

const isProjectedBox = (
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
		!isSingleBackgroundFill(element, computedStyle)
	)
		return false;
	return true;
};

// A translucent CSS color is rasterized to premultiplied bytes before
// layer opacity is applied. The projected shader expects straight RGB and
// multiplies by opacity before computing fractional edge coverage.
const projectedPaint = (background: string, opacity: number) => {
	if (background.startsWith('rgb(')) return {color: background, opacity};
	const rgba = /^rgba\((\d+, \d+, \d+), ([0-9.]+)\)$/.exec(background);
	if (!rgba) return null;
	const alpha = Math.round(Number(rgba[2]) * 255);
	const combined = Math.round(alpha * opacity);
	if (!combined) return null;
	const channels = rgba[1].split(', ').map((value) => {
		const premultiplied = Math.round((Number(value) * alpha) / 255);
		return Math.round((Math.round(premultiplied * opacity) * 255) / combined);
	});
	return {color: 'rgb(' + channels.join(', ') + ')', opacity: combined / 255};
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
	[m.a, m.d, m.e, m.f].every(Number.isFinite) &&
	Number.isFinite(m.inverse().m11);

// Depth partitioning and painting must use the same plane. Otherwise
// the split can cut through the wrong card after snapping a layer origin.
export const getProjectedFill = (
	element: HTMLElement | SVGElement,
	transforms: ReturnType<typeof calculateTransforms>,
	origin: ProjectedOrigin | null,
) => {
	if (!isProjectedBox(element, transforms)) return null;
	const {totalMatrix, computedStyle} = transforms;
	const agent = element.ownerDocument.defaultView?.navigator.userAgent ?? '';
	if (!/Chrome\/|Chromium\//.test(agent)) return null;
	const paint = projectedPaint(
		computedStyle.backgroundColor,
		transforms.opacity,
	);
	if (!paint) return null;
	const {color, opacity} = paint;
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
			return {in3DGroup, ...snapped, opacity, color};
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
		if (hasHardImageEdges()) return null;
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

	return {in3DGroup, ...geometry, opacity, color};
};

const localTextOffset = (
	totalMatrix: DOMMatrixReadOnly,
	internalState: {textPivotOffsetX: number; textPivotOffsetY: number},
	pivotOffset: number,
) => {
	// The correction is a displacement in the parent surface. Invert
	// only the linear part so the layer translation is applied once.
	let offsetX = internalState.textPivotOffsetX;
	let offsetY = internalState.textPivotOffsetY + pivotOffset;
	const {a, b, c, d} = totalMatrix;
	const determinant = a * d - b * c;
	if ((offsetX || offsetY) && totalMatrix.is2D && determinant !== 0) {
		const x = (d * offsetX - c * offsetY) / determinant;
		offsetY = (a * offsetY - b * offsetX) / determinant;
		offsetX = x;
	}

	return {textPivotOffsetX: offsetX, textPivotOffsetY: offsetY};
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

// A caption or a layout wrapper can come before the full-size image.
// Check only perspective surfaces eligible for a higher raster density.
// A clip path does not reduce getBoundingClientRect(). Check in local
// coordinates because percentages resolve before the card is projected.
const hasEmptyPhotoClip = (image: HTMLImageElement, host: Element) => {
	for (let node: Element | null = image; node; node = node.parentElement) {
		const {clipPath} = getComputedStyle(node);
		if (node instanceof HTMLElement && clipPath.startsWith('inset(')) {
			const rect = new DOMRect(0, 0, node.offsetWidth, node.offsetHeight);
			const inset = parseClipPath(clipPath, rect);
			if (inset.type === 'inset') {
				const visible = getInsetRect(rect, inset);
				if (!visible.width || !visible.height) return true;
			}
		}

		if (node === host) break;
	}

	return false;
};

// createLayer() rounds up. Dividing 112 texels by 1.2 and multiplying
// back can otherwise allocate 113 rows and stretch the texture.
const cropExtent = (texels: number, scale: number) => {
	const size = texels / scale;
	return size * scale > texels ? size * (1 - Number.EPSILON) : size;
};

const isUnpaintedPhotoBox = (style: CSSStyleDeclaration) =>
	style.backgroundColor === 'rgba(0, 0, 0, 0)' &&
	style.backgroundImage === 'none' &&
	style.clipPath === 'none' &&
	style.boxShadow === 'none' &&
	style.borderWidth === '0px' &&
	style.borderRadius === '0px' &&
	style.padding === '0px' &&
	style.outlineStyle === 'none';

// A standalone bitmap, including a cover crop, can be composited from its own
// resolution. A painted background or a mask instead creates a CSS layer.
const getImageDensity = (
	element: Element,
	style: CSSStyleDeclaration,
	rect: DOMRect,
) => {
	if (
		!(element instanceof HTMLImageElement) ||
		!isUnpaintedPhotoBox(style) ||
		isSvgImage(element) ||
		element.srcset ||
		element.parentElement instanceof HTMLPictureElement ||
		style.imageRendering !== 'auto' ||
		(style.objectFit !== 'cover' &&
			style.objectFit !== 'contain' &&
			style.objectFit !== 'fill') ||
		rect.width <= 0 ||
		rect.height <= 0 ||
		element.naturalWidth < rect.width ||
		element.naturalHeight < rect.height ||
		(style.objectFit !== 'cover' &&
			element.naturalWidth * rect.height !== element.naturalHeight * rect.width)
	)
		return null;
	// Cover scales until the shorter relative dimension fills the box.
	// The other dimension is clipped and must not increase raster density.
	return Math.min(
		element.naturalWidth / rect.width,
		element.naturalHeight / rect.height,
	);
};

// A transparent layout wrapper can leave the image on its own compositor
// layer. A painted card, clip, or transformed child needs a separate grid.
const getBitmapDensity = (
	element: Element,
	style: CSSStyleDeclaration,
	rect: DOMRect,
) => {
	if (element instanceof HTMLImageElement)
		return getImageDensity(element, style, rect);
	const image = element.firstElementChild;
	if (
		!(image instanceof HTMLImageElement) ||
		element.childElementCount !== 1 ||
		style.overflow !== 'visible' ||
		!isUnpaintedPhotoBox(style) ||
		element.textContent?.trim() ||
		image.offsetLeft !== 0 ||
		image.offsetTop !== 0
	)
		return null;
	const childStyle = getComputedStyle(image);
	if (
		childStyle.objectFit !== 'cover' ||
		childStyle.transform !== 'none' ||
		childStyle.translate !== 'none' ||
		childStyle.rotate !== 'none' ||
		childStyle.scale !== 'none' ||
		childStyle.filter !== 'none' ||
		childStyle.maskImage !== 'none' ||
		childStyle.opacity !== '1' ||
		childStyle.mixBlendMode !== 'normal' ||
		parseFloat(childStyle.width) !== rect.width ||
		parseFloat(childStyle.height) !== rect.height
	)
		return null;
	if (getImageDensity(image, childStyle, rect) === null) return null;
	// Chromium chooses one density after snapping the two fitted edges.
	// A fractional cover crop can make the clipped axis the denser one.
	const fit = calculateObjectFit({
		objectFit: 'cover',
		objectPosition: childStyle.objectPosition,
		quantizePosition: true,
		snapOrigin: rect,
		containerSize: rect,
		zoom: image.currentCSSZoom ?? 1,
		contentOffset: null,
		visibleOverflow: null,
		intrinsicSize: {width: image.naturalWidth, height: image.naturalHeight},
	});
	if (fit.bitmap.width <= 0 || fit.bitmap.height <= 0) return null;
	return Math.max(
		image.naturalWidth / fit.bitmap.width,
		image.naturalHeight / fit.bitmap.height,
	);
};

// A child backdrop needs its full input area. Changing the raster scale
// can also push a supported blur past the device-space sigma limit.
const hasChildBackdrop = (host: Element) => {
	for (const child of host.querySelectorAll('*')) {
		const filter = getComputedStyle(child).backdropFilter;
		if (filter && filter !== 'none') return true;
	}

	return false;
};

const hasFillingPhoto = (
	element: HTMLElement | SVGElement,
	rect: DOMRect,
	visibility: InternalState['visibility'],
) => {
	const images =
		element instanceof HTMLImageElement
			? [element]
			: element.getElementsByTagName('img');
	for (let i = 0; i < images.length; i++) {
		const image = images[i];
		if (isSvgImage(image)) continue;
		if (image.naturalWidth < rect.width || image.naturalHeight < rect.height)
			continue;
		if (image === element) return !hasEmptyPhotoClip(image, element);
		const zoom = (image.currentCSSZoom ?? 1) / (element.currentCSSZoom ?? 1);
		if (
			image.offsetWidth * zoom < element.clientWidth ||
			image.offsetHeight * zoom < element.clientHeight
		)
			continue;
		if (
			visibility.has(image)
				? visibility.get(image) !== 'visible'
				: isHiddenInComposition(image, element, getComputedStyle(image))
		)
			continue;
		// The scaffold itself is hidden, so use the composition's visibility
		// above and only ask the browser about opacity and box generation.
		if (image.checkVisibility?.({opacityProperty: true}) === false) continue;
		const host = element.getBoundingClientRect();
		const bounds = image.getBoundingClientRect();
		if (
			bounds.width > 0 &&
			bounds.height > 0 &&
			bounds.right > host.left &&
			bounds.left < host.right &&
			bounds.bottom > host.top &&
			bounds.top < host.bottom &&
			!hasEmptyPhotoClip(image, element)
		)
			return true;
	}

	return false;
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
	draw: DrawFn | null;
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
		layoutTranslation: internalState.layoutTranslation,
		filterHandled: internalState.filteredLayer === element,
		textMeasurement,
		element,
		rootElement,
		transformStyleCache,
		isolated: isolatedElements.has(element),
	});

	const hasTextEffect = internalState.hasTextEffect || transforms.hasTextEffect;
	// Foreground opacity layers can start below the filter or text clip
	// that set the mask baseline. Keep the same layer exclusions in both walks.
	// drawText restores scroll displacement after rounding the local baseline.
	if (
		textMeasurement &&
		(hasTextEffect || textMeasurement.onlyBackgroundClipText) &&
		!transforms.canSnapLayer(null, internalState.translatedTextLayer)
	) {
		textMeasurement.preserveBaseline = true;
	}

	if (
		textMeasurement &&
		(internalState.textAncestorY || internalState.textPivotY !== null) &&
		(transforms.snappedYOnly || transforms.canSnapText())
	) {
		transforms.totalMatrix.e += internalState.textPivotOffsetX;
		transforms.totalMatrix.f += internalState.textPivotOffsetY;
		textMeasurement.layerTop =
			(textMeasurement.layerTop ?? internalState.textPivotY ?? 0) +
			internalState.textAncestorY;
	} else if (textMeasurement?.layerTop === null && scale === 1) {
		// Individual translations are measured in glyph bounds, outside the canvas matrix.
		// X scrolling can disable both axes of transform snapping even when
		// inverse scales cancel to a pure vertical translation.
		textMeasurement.individualY =
			internalState.textAncestorY +
			transforms.getOuterTranslation(
				internalState.projectedOrigin?.root === rootElement
					? internalState.projectedOrigin
					: null,
			).y;
		if (
			transforms.hasCssTransform &&
			(textMeasurement.individualY !== 0 ||
				!Number.isInteger(transforms.totalMatrix.f)) &&
			!transforms.canSnapText()
		)
			textMeasurement.disableTextSnap = true;
	}

	const {opacity, computedStyle, precompositing} = transforms;
	const rotatedClip = groupsRotatedCanvas(element, transforms, scale)
		? transforms.getProjectedFillGeometry(null)
		: null;
	const bitmapOffset = rotatedClip
		? {
				x: transforms.dimensions.x - rotatedClip.dimensions.x,
				y: transforms.dimensions.y - rotatedClip.dimensions.y,
			}
		: null;
	if (rotatedClip) {
		precompositing.needsIsolation = true;
		precompositing.needsPrecompositing = true;
	}

	const canvasGeometry = rotatedClip
		? {...rotatedClip, opacityCanvas: null}
		: getCanvasZoom(element, transforms, scale, internalState.zoomedCanvas);
	const measured = transforms.totalMatrix;
	const dimensions = canvasGeometry?.dimensions ?? transforms.dimensions;
	const opacityCanvas = canvasGeometry?.opacityCanvas ?? null;
	const unfilteredOpacity =
		opacity < 1 &&
		!precompositing.needsMaskImage &&
		!precompositing.needsSvgClip &&
		!precompositing.needsFilterPrecompositing &&
		!precompositing.needsBlendMode;
	// A rounded inset painted directly in SVG already snaps its children.
	// When we rasterize the subtree instead, align its scale origin just as
	// for an opacity group, before clipping the resulting bitmap.
	const uniformScale =
		internalState.textPivotY === null &&
		!canvasGeometry &&
		!internalState.disableTextSnap &&
		measured.is2D &&
		measured.a === measured.d &&
		measured.a > 0 &&
		measured.a !== 1 &&
		measured.b === 0 &&
		measured.c === 0;
	const scaledInset =
		uniformScale &&
		!precompositing.needs3DTransformViaWebGL &&
		typeof precompositing.needsSvgClip === 'string' &&
		!precompositing.needsFilterPrecompositing &&
		!precompositing.needsMaskImage &&
		!precompositing.needsBlendMode;
	const scaledInsetPaint =
		scaledInset && opacity === 1 ? getInsetPaint(element, computedStyle) : null;
	const scaledLayer =
		uniformScale &&
		((unfilteredOpacity && precompositing.needsIsolation) ||
			(scaledInset && !scaledInsetPaint))
			? transforms.getSnappedLayer(internalState.layoutTranslation)
			: null;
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
	let totalMatrix =
		canvasGeometry?.matrix ?? scaledLayer?.matrix ?? plane?.matrix ?? measured;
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
		// A collapsed overflow wrapper still needs to install its empty clip.
		(!canvasGeometry || element instanceof HTMLCanvasElement) &&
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
		isProjectedBox(element, transforms) &&
		computedStyle.backgroundColor.startsWith('rgb(') &&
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
		rasterDimensions.left - rasterParent.x,
		rasterDimensions.top - rasterParent.y,
		dimensions.width,
		dimensions.height,
	);

	const unfilteredGroup =
		!precompositing.needsMaskImage &&
		!precompositing.needsFilterPrecompositing &&
		!precompositing.needsBlendMode;
	const unitTransform =
		totalMatrix.a === 1 &&
		totalMatrix.d === 1 &&
		totalMatrix.b === 0 &&
		totalMatrix.c === 0 &&
		totalMatrix.is2D;
	const plainOpacity = unfilteredOpacity && unitTransform;
	const singleFill =
		plainOpacity && isSingleBackgroundFill(element, computedStyle);
	// Chromium rounds a solid CSS fill like a direct canvas paint. Firefox
	// instead matches the image composite. The inner layer must not apply
	// opacity a second time.
	const userAgent =
		unfilteredOpacity ||
		precompositing.needsSvgClip !== null ||
		precompositing.needsFilterPrecompositing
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
			(generated ? {...generated, opacity} : null) ??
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
		const paintSolid = (childColor: string | null) => {
			const paint = childColor
				? {
						...transforms.getProjectedFillGeometry(grid),
						in3DGroup: false,
						color: childColor,
						opacity,
					}
				: fill;
			return (
				paint &&
				drawPerspectiveFill({
					panels: null,
					opacity: paint.opacity,
					in3DGroup: paint.in3DGroup,
					projectedFill: internalState.projectedFill,
					context,
					dimensions: paint.dimensions,
					matrix: paint.matrix,
					parentRect:
						generated || paint.dimensions === dimensions
							? rasterParent
							: projectedParent,
					scale,
					color: paint.color,
				})
			);
		};

		let precomposeRect: DOMRect | null = null;
		let projectedCrop: DOMRect | null = null;
		let filterInput: DOMRect | null = null;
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
				if (!precomposeRect && !plane) projectedCrop = tentativePrecomposeRect;
				precomposeRect = getWiderRectAndExpand({
					firstRect: precomposeRect,
					secondRect:
						plane?.toRaster(tentativePrecomposeRect) ?? tentativePrecomposeRect,
				});
			} else if (!precompositing.needsFilterPrecompositing) {
				// The inverse scale cap protects texture allocation. It can also
				// reject a long solid plane that still covers several device pixels.
				if (
					totalMatrix.m14 === 0 &&
					totalMatrix.m24 === 0 &&
					totalMatrix.m44 > 0 &&
					doRectsIntersect(
						transformDOMRect({matrix: totalMatrix, rect: rasterDimensions}),
						rasterParent,
					) &&
					// A collapsed Z axis still projects a rectangle, but CSS
					// suppresses the entire face for a singular 3D transform.
					Number.isFinite(totalMatrix.inverse().m11) &&
					(await paintSolid(null))
				)
					return {type: 'skip-children'};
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

			const rects = getFilterRects({
				projected: plane !== null,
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

			filterInput = plane?.toRaster(rects.input) ?? rects.input;
			precomposeRect = roundToExpandRect(
				getWiderRectAndExpand({
					firstRect: precomposeRect,
					secondRect: plane?.toRaster(rects.output) ?? rects.output,
				}),
			);
		}

		// Rasterize rotated text and aligned cover images before applying opacity.
		// The inner walk must see the transform, so only move a transform
		// owned by the layer root. Ancestors are outside that walk.
		const canTransformLayer =
			element.childElementCount > 0 &&
			internalState.textPivotY === null &&
			unfilteredOpacity &&
			needsGroup &&
			!preserve3d &&
			!origin &&
			!canvasGeometry &&
			scale === 1 &&
			totalMatrix.is2D &&
			(totalMatrix.b !== 0 || (totalMatrix.a > 0 && totalMatrix.a !== 1)) &&
			totalMatrix.a === totalMatrix.d &&
			totalMatrix.b === -totalMatrix.c &&
			transforms.ownTransformOnly &&
			/Chrome\/|Chromium\//.test(userAgent) &&
			element instanceof HTMLElement;

		let rotatedTop = internalState.textPivotY;
		if (needsGroup) {
			const rotated = Boolean(
				!canTransformLayer &&
				!plane &&
				scale === 1 &&
				unfilteredGroup &&
				((!precomposeRect && unfilteredOpacity) ||
					precompositing.needsSvgClip !== null) &&
				totalMatrix.is2D &&
				(totalMatrix.b || totalMatrix.c) &&
				rotatedTop === null &&
				/Chrome\/|Chromium\//.test(userAgent) &&
				element.textContent?.trim(),
			);
			const bounds = getBiggestBoundingClientRect(
				element,
				{
					includePaintOutsets: true,
					scope: plane
						? 'projected-subtree'
						: rotated
							? 'rotated-subtree'
							: 'subtree',
					filterRoot,
				},
				precompositing.needsSvgClip !== null || opacity < 1 ? true : 'zoomed',
			);
			if (rotated) {
				// The layer capture removes the rotation. Keep its baseline local
				// so a fractional top cannot shift the glyphs along the rotated axis.
				rotatedTop = dimensions.top;
				const snapped = transforms.snapGradientBox(
					dimensions,
					new DOMRect(),
					internalState.layoutTranslation,
				);
				const dx = dimensions.left - snapped.left;
				const dy = dimensions.top - snapped.top;

				const captureRect = precomposeRect
					? getWiderRectAndExpand({
							firstRect: precomposeRect,
							secondRect: bounds,
						})
					: bounds;
				captureRect.x -= dx;
				captureRect.y -= dy;
				precomposeRect = roundToExpandRect(captureRect);
				precomposeRect.x += dx;
				precomposeRect.y += dy;
				totalMatrix.e -= dx;
				totalMatrix.f -= dy;
			} else {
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
		}

		if (!precomposeRect) {
			throw new Error('Precompose rect not found');
		}

		if (bitmapOffset) {
			// Start the capture on the bitmap grid, then undo its layout offset
			// in local coordinates before applying the rotation.
			const {x: dx, y: dy} = bitmapOffset;
			if (dx || dy) {
				precomposeRect.x -= dx;
				precomposeRect.y -= dy;
				precomposeRect = roundToExpandRect(precomposeRect);
				precomposeRect.x += dx;
				precomposeRect.y += dy;
				totalMatrix = totalMatrix.translate(-dx, -dy);
			}
		}

		if (precomposeRect.width <= 0 || precomposeRect.height <= 0) {
			return {type: 'continue', cleanupAfterChildren: null};
		}

		// Precomposed surfaces use the unsnapped box transform. Retain the
		// text pivot separately so it still rounds as it did outside the group.
		const scaledPivot =
			(totalMatrix.d !== 1 || totalMatrix.a !== 1) &&
			totalMatrix.is2D &&
			totalMatrix.d > 0 &&
			totalMatrix.a !== 0 &&
			(totalMatrix.a === totalMatrix.d ||
				(scale === 1 &&
					unfilteredOpacity &&
					Boolean(element.textContent?.trim()))) &&
			totalMatrix.b === 0 &&
			totalMatrix.c === 0;
		// An enlarged uniform mask snaps glyphs on the mask bitmap grid.
		// Applying the CSS pivot too would shift the ink inside that mask.
		const enlargedMask =
			precompositing.needsMaskImage &&
			totalMatrix.a > 1 &&
			totalMatrix.a === totalMatrix.d;
		const pivot =
			!scaledLayer &&
			!enlargedMask &&
			(unitTransform || scaledPivot) &&
			(scale === 1 || internalState.textPivotY !== null) &&
			!internalState.disableTextSnap
				? transforms.getScaledTextOrigin(internalState.textPivotY)
				: null;
		const {a, b, c, d} = totalMatrix;
		const {textPivotOffsetX: offsetX, textPivotOffsetY: offsetY} =
			localTextOffset(totalMatrix, internalState, pivot?.offset ?? 0);
		const textPivotY = pivot?.top ?? rotatedTop;
		// A correction can span many local pixels after inverse scaling.
		// Include both ink positions before viewport culling. Subpixel
		// shifts stay on the existing padded grid to avoid resampling.
		if (
			(Math.abs(offsetX) >= 1 || Math.abs(offsetY) >= 1) &&
			element.textContent?.trim()
		) {
			precomposeRect = new DOMRect(
				precomposeRect.x + Math.min(0, Math.floor(offsetX)),
				precomposeRect.y + Math.min(0, Math.floor(offsetY)),
				precomposeRect.width + Math.ceil(Math.abs(offsetX)),
				precomposeRect.height + Math.ceil(Math.abs(offsetY)),
			);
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
		let insetPaint = scaledInsetPaint;
		if (
			!scaledInset &&
			clip !== null &&
			// Scaled URL clips need the mask layer to preserve fractional layout bounds.
			(typeof clip === 'string' ||
				(scale === 1 && totalMatrix.isIdentity && !element.hasChildNodes())) &&
			!precompositing.needs3DTransformViaWebGL &&
			!precompositing.needsFilterPrecompositing &&
			!precompositing.needsMaskImage &&
			!precompositing.needsBlendMode &&
			opacity === 1
		) {
			insetPaint = getInsetPaint(element, computedStyle);
		}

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
			isProjectedBox(element, transforms) &&
			computedStyle.backgroundColor.startsWith('rgb(') &&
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
			const solidRect = transformDOMRect({
				rect: fill.dimensions,
				matrix: fill.matrix,
			});
			context.save();
			context.resetTransform();
			context.fillStyle = computedStyle.backgroundColor;
			context.globalAlpha *= opacity;
			context.fillRect(
				(solidRect.x - projectedParent.x) * scale,
				(solidRect.y - projectedParent.y) * scale,
				solidRect.width * scale,
				solidRect.height * scale,
			);
			context.restore();
			return {type: 'skip-children'};
		}

		// A transparent projective wrapper with a single coincident solid child
		// paints one quad. Sampling an intermediate texture changes edge coverage.
		let wrappedColor: string | null = null;
		const face = element.firstElementChild;
		if (
			!hidden &&
			!needsGroup &&
			!preserve3d &&
			opacity === 1 &&
			precompositing.needs3DTransformViaWebGL &&
			!precompositing.needsMaskImage &&
			(totalMatrix.m14 !== 0 || totalMatrix.m24 !== 0) &&
			face instanceof HTMLDivElement &&
			!face.hasChildNodes() &&
			context.filter === 'none' &&
			computedStyle.filter === 'none' &&
			computedStyle.contentVisibility === 'visible' &&
			computedStyle.clip === 'auto' &&
			computedStyle.display !== 'list-item' &&
			!hasPreserve3dParent(element) &&
			/Chrome\/|Chromium\//.test(navigator.userAgent) &&
			!hasGeneratedBoxes(element) &&
			wrapsSingleFill(element, computedStyle, internalState.visibility)
		) {
			const style = getComputedStyle(face);
			const bounds = face.getBoundingClientRect();
			if (
				style.backgroundColor.startsWith('rgb(') &&
				style.backfaceVisibility === 'visible' &&
				style.clip === 'auto' &&
				style.offsetPath === 'none' &&
				style.display !== 'contents' &&
				style.display !== 'list-item' &&
				(internalState.visibility.has(face)
					? internalState.visibility.get(face) === 'visible'
					: !isHiddenInComposition(face, rootElement, style)) &&
				bounds.x === dimensions.x &&
				bounds.y === dimensions.y &&
				bounds.width === dimensions.width &&
				bounds.height === dimensions.height
			)
				wrappedColor = style.backgroundColor;
		}

		if (await paintSolid(wrappedColor)) return {type: 'skip-children'};

		const filter = precompositing.needsFilterPrecompositing;
		const filteredGradients =
			filter &&
			!filter.includes('url(') &&
			getLinearLayers(computedStyle) !== null;
		// Rotated and non-uniform opacity layers rasterize at unit density before
		// resampling. Align that grid to the corrected baseline and expand
		// outwards so moving its origin never cuts off the original ink.
		const rotatedPivot =
			textPivotY !== null &&
			totalMatrix.is2D &&
			(b !== 0 || c !== 0) &&
			needsGroup;
		if (rotatedPivot) {
			// The bounds already round outwards. Take the first and last
			// pivot-aligned rows inside them so fractional motion doesn't
			// add a row and change the texture's bilinear sampling.
			const top = Math.ceil(precomposeRect.top - textPivotY);
			const bottom = Math.floor(precomposeRect.bottom - textPivotY);
			// Cover the discarded partial rows plus the subpixel correction.
			precomposeRect = new DOMRect(
				precomposeRect.x - 1 + (offsetX - Math.round(offsetX)),
				top - 2 + textPivotY + (offsetY - Math.round(offsetY)),
				precomposeRect.width + 2,
				bottom - top + 4,
			);
		}

		if (pivot && scaledPivot && a !== d) {
			const originY = pivot.top + offsetY;
			const y = Math.floor(precomposeRect.top - originY) + originY;
			precomposeRect = new DOMRect(
				precomposeRect.x,
				y,
				precomposeRect.width,
				Math.ceil(precomposeRect.bottom - y),
			);
		}

		const hasBackdrop = Boolean(
			computedStyle.backdropFilter && computedStyle.backdropFilter !== 'none',
		);
		// A rounded backdrop needs the original border box for its mask.
		// Cropping the box before painting creates corners at the viewport edge.
		if (
			is3DPrecomposition &&
			scale === 1 &&
			hasBackdrop &&
			parseFloat(computedStyle.borderRadius) > 0
		) {
			const expanded = roundToExpandRect(
				getWiderRectAndExpand({
					firstRect: precomposeRect,
					secondRect: rasterDimensions,
				}),
			);
			if (expanded.width <= 4096 && expanded.height <= 4096)
				precomposeRect = expanded;
		}

		const projectedDropShadow =
			is3DPrecomposition &&
			(totalMatrix.m14 !== 0 || totalMatrix.m24 !== 0) &&
			filter?.startsWith('drop-shadow(') &&
			!precompositing.needsMaskImage &&
			!precompositing.needsSvgClip &&
			!filter.includes('url(') &&
			/Chrome\/|Chromium\//.test(navigator.userAgent);
		// Software Chromium samples the original layer at its compositor scale.
		const perspectiveShadow = Boolean(
			projectedDropShadow &&
			isSingleBackgroundFill(element, computedStyle) &&
			!hasHardImageEdges(),
		);
		const depth = is3DPrecomposition
			? gradientDepth(element, computedStyle, totalMatrix)
			: null;
		const canvasGroup = filter && isCanvasFilterGroup(element, filter);
		const coverChild =
			canTransformLayer && element.childElementCount === 1
				? element.firstElementChild
				: null;
		const coverStyle =
			coverChild instanceof HTMLImageElement
				? getComputedStyle(coverChild)
				: null;
		const rasterizeInDeviceSpace =
			canTransformLayer &&
			((totalMatrix.b !== 0 && Boolean(element.textContent?.trim())) ||
				(coverChild instanceof HTMLImageElement &&
					coverStyle !== null &&
					coverStyle.transform === 'none' &&
					coverStyle.rotate === 'none' &&
					coverStyle.scale === 'none' &&
					canSnapCover({
						image: coverChild,
						style: coverStyle,
						box: coverChild.getBoundingClientRect(),
						matrix: totalMatrix,
						context,
					})));
		if (rasterizeInDeviceSpace) {
			transforms.restore();
			precomposeRect = roundToExpandRect(visibleRect);
			totalMatrix = new DOMMatrix();
		}

		// The mask is applied before rotating the bitmap. Rasterize both at
		// the zoomed size and align the capture padding to the bitmap origin.
		let rasterScale = scale;
		if (opacityCanvas && precompositing.needsMaskImage && totalMatrix.b !== 0) {
			const density = scale * Math.hypot(totalMatrix.a, totalMatrix.b);
			if (
				density > scale &&
				Math.max(precomposeRect.width, precomposeRect.height) * density + 2 <=
					MAX_LAYER_SIZE
			) {
				const left = Math.floor(
					(precomposeRect.left - rasterDimensions.left) * density,
				);
				const top = Math.floor(
					(precomposeRect.top - rasterDimensions.top) * density,
				);
				const right = Math.ceil(
					(precomposeRect.right - rasterDimensions.left) * density,
				);
				const bottom = Math.ceil(
					(precomposeRect.bottom - rasterDimensions.top) * density,
				);
				precomposeRect = new DOMRect(
					rasterDimensions.left + left / density,
					rasterDimensions.top + top / density,
					(right - left) / density,
					(bottom - top) / density,
				);
				rasterScale = density;
			}
		}

		const fullLayer = getPrecomposedLayerGeometry({
			alignBackdrop:
				hasBackdrop && /Chrome\/|Chromium\//.test(navigator.userAgent),
			gradientDepth: depth,
			dimensions: rasterDimensions,
			precomposeRect,
			totalMatrix,
			parentRect: rasterParent,
			scale: rasterScale,
			// A stretched filter surface can soften hard edges between children
			// in the same way as hard stops in a gradient.
			preserveGradientDensity: Boolean(filteredGradients || canvasGroup),
			perspectiveShadow,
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
		// The filter bounds can reintroduce distant children after the 3D
		// viewport crop. Keep the original texture grid for smaller planes.
		const oversizedPlane =
			is3DPrecomposition &&
			filter &&
			!filter.includes('url(') &&
			Math.max(fullLayer.rect.width, fullLayer.rect.height) * fullLayer.scale >
				MAX_LAYER_SIZE;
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
			rasterParent.x,
			rasterParent.y,
			context.canvas.width / scale,
			context.canvas.height / scale,
		);
		const visibleLayer =
			clipToParent || oversizedPlane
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
			: oversizedPlane || (boundedFilter && !is3DPrecomposition)
				? boundFilterRaster(visibleLayer, totalMatrix, scale, context.canvas)
				: visibleLayer;
		const {
			rect: initialRect,
			scale: defaultScale,
			pixelWidth: layerPixelWidth,
			pixelHeight: layerPixelHeight,
		} = layer;

		const shadowInput =
			projectedDropShadow &&
			!oversizedPlane &&
			!perspectiveShadow &&
			!fullLayer.projectedRect &&
			Math.max(initialRect.width, initialRect.height) <= MAX_LAYER_SIZE
				? filterInput
				: null;
		// Chromium samples the layer origin even when it is the far
		// corner. A mirrored tilt can therefore keep a lower density.
		// Use the same unit square as a shadow source. Skip
		// larger captures, filters and other content.
		const photoMask = precompositing.needsMaskImage;
		// Chromium rasterizes a card with a clip or a solid image background
		// differently from a standalone composited image.
		const paintedPhoto =
			is3DPrecomposition &&
			defaultScale === 2 &&
			(element instanceof HTMLImageElement
				? computedStyle.backgroundColor.startsWith('rgb(')
				: computedStyle.overflow === 'hidden' ||
					computedStyle.overflow === 'clip');
		const bitmapDensity =
			is3DPrecomposition &&
			scale === 1 &&
			!photoMask &&
			!needsGroup &&
			opacity === 1
				? getBitmapDensity(element, computedStyle, rasterDimensions)
				: null;
		const useLayerDensity =
			defaultScale === 1 ||
			(defaultScale === 2 && (Boolean(photoMask) || paintedPhoto));
		// Keep the same texture grid when the rotation passes through zero.
		const frontFacingCover =
			bitmapDensity !== null &&
			element.firstElementChild instanceof HTMLImageElement &&
			totalMatrix.m34 !== 0 &&
			totalMatrix.m14 === 0 &&
			totalMatrix.m24 === 0 &&
			totalMatrix.a === 1 &&
			totalMatrix.d === 1 &&
			totalMatrix.b === 0 &&
			totalMatrix.c === 0;
		const tiltedPhoto =
			is3DPrecomposition &&
			!hasBackdrop &&
			(frontFacingCover || totalMatrix.m14 !== 0 || totalMatrix.m24 !== 0) &&
			scale === 1 &&
			(useLayerDensity || (defaultScale === 2 && bitmapDensity !== null)) &&
			!filter &&
			!preserve3d &&
			// Apply the fade after projection. Gradient masks paint into the same
			// source grid as the photo, while clip paths and blends have their own grid.
			((!needsGroup && !photoMask) ||
				(computedStyle.clipPath === 'none' &&
					!precompositing.needsBlendMode &&
					!precompositing.needsSvgClip &&
					(unfilteredOpacity ||
						(photoMask?.type === 'layers' &&
							photoMask.layers.every(
								(maskLayer) => maskLayer?.type === 'gradient',
							))))) &&
			layerPixelWidth === null &&
			layerPixelHeight === null &&
			/Chrome\/|Chromium\//.test(navigator.userAgent) &&
			hasFillingPhoto(element, rasterDimensions, internalState.visibility) &&
			!(element.childElementCount > 0 && hasChildBackdrop(element));
		const sourceScale =
			shadowInput || tiltedPhoto
				? shadowSourceScale({
						matrix: totalMatrix,
						dimensions: rasterDimensions,
						layerRect: initialRect,
						scale,
					})
				: defaultScale;

		// Limit the extra texture area to 4x even near the camera plane.
		// Chromium halves the source until the next level would undersample
		// the projected origin. A cover wrapper can also end on a partial texel.
		const divisor =
			tiltedPhoto && bitmapDensity !== null
				? 2 ** Math.max(0, Math.floor(Math.log2(bitmapDensity / sourceScale)))
				: null;
		const bitmapScale =
			divisor !== null && bitmapDensity !== null
				? bitmapDensity / divisor
				: null;
		const wholeTexels =
			bitmapScale !== null &&
			Number.isInteger(bitmapScale * rasterDimensions.width) &&
			Number.isInteger(bitmapScale * rasterDimensions.height);
		const coverImage =
			bitmapScale !== null &&
			bitmapScale > 1 &&
			element.firstElementChild instanceof HTMLImageElement
				? element.firstElementChild
				: null;
		// Reserve two texels for outward rounding and two for linear sampling.
		const useBitmap =
			bitmapScale !== null &&
			bitmapScale <= 2 &&
			(wholeTexels || coverImage !== null) &&
			Math.ceil(Math.max(initialRect.width, initialRect.height) * bitmapScale) +
				4 <=
				MAX_LAYER_SIZE;
		let layerScale = shadowInput ? sourceScale : defaultScale;
		if (useBitmap) {
			layerScale = bitmapScale;
		} else if (tiltedPhoto && useLayerDensity) {
			layerScale = Math.min(2, sourceScale);
		}

		let layerRect = initialRect;
		const visibleCrop = initialRect === precomposeRect ? projectedCrop : null;
		if (
			tiltedPhoto &&
			layerScale > 1 &&
			(useBitmap || (visibleCrop && (defaultScale === 1 || photoMask)))
		) {
			// Align the crop to the bitmap's origin. A fractional density can
			// put the first texel halfway between pixels in page coordinates.
			const crop = visibleCrop ?? initialRect;
			const x = useBitmap ? rasterDimensions.left : 0;
			const y = useBitmap ? rasterDimensions.top : 0;
			// Linear filtering can sample one texel past the visible crop.
			// Keep the neighbor at viewport edges, never beyond the image.
			let left = Math.floor((crop.left - x) * layerScale);
			let top = Math.floor((crop.top - y) * layerScale);
			let right = Math.ceil((crop.right - x) * layerScale);
			let bottom = Math.ceil((crop.bottom - y) * layerScale);
			if (useBitmap && visibleCrop && sourceScale > layerScale) {
				left = Math.max(0, left - 1);
				top = Math.max(0, top - 1);
				right = Math.min(rasterDimensions.width * layerScale, right + 1);
				bottom = Math.min(rasterDimensions.height * layerScale, bottom + 1);
			}

			layerRect = new DOMRect(
				x + left / layerScale,
				y + top / layerScale,
				cropExtent(right - left, layerScale),
				cropExtent(bottom - top, layerScale),
			);
		}

		const textMaskLayer =
			layerScale !== scale &&
			layerScale === scale * totalMatrix.a &&
			totalMatrix.is2D &&
			totalMatrix.a === totalMatrix.d &&
			totalMatrix.b === 0 &&
			totalMatrix.c === 0 &&
			unfilteredOpacity &&
			computedStyle.backgroundClip.includes('text') &&
			/Chrome\/|Chromium\//.test(userAgent)
				? {host: element, factor: layerScale / scale}
				: null;
		// A restarted walk cannot see the scaled ancestor. Preserve its
		// fractional origin so the glyph baseline snaps in layer coordinates.
		const offset = bitmapOffset ?? scaledLayer?.layerOffset;
		const layerOriginY = offset
			? offset.y + internalState.layoutTranslation.y
			: internalState.textAncestorY;
		// Snap glyph baselines relative to the same raster origin as the plane.
		const inheritedY =
			(pivot ? 0 : transforms.getTextAncestorY()) +
			(plane ? plane.origin.y - (origin?.y ?? 0) : 0);
		// A newly aligned plane already projects the ancestor translations.
		const outer = plane ? {x: 0, y: 0} : transforms.getOuterTranslation(origin);
		const textAncestorY = layerOriginY + inheritedY;
		// Layout edges in the bitmap must retain the displacement already
		// applied by the layer matrix, or a child can snap a second time.
		if (offset) {
			outer.x += offset.x;
			outer.y += offset.y;
		}

		// The layer walk stops at this element, so preserve exclusions from
		// scrollers and transforms outside it just as for a text mask.
		// A nested foreground layer no longer sees the outer text mask's translation.
		const translatedTextLayer = transforms.translatedLayer(
			internalState.translatedTextLayer,
		);
		const disableTextSnap =
			internalState.disableTextSnap ||
			!transforms.canSnapLayer(scale > 1, internalState.translatedTextLayer);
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
		const backdropBlur = computedStyle.backdropFilter?.startsWith('blur(');
		const planeBackdrop =
			is3DPrecomposition &&
			(layerScale === scale ||
				fullLayer.backdropOrigin ||
				(layerScale > scale && backdropBlur));
		const maskedBackdrop =
			precompositing.needsMaskImage &&
			backdropBlur &&
			totalMatrix.isIdentity &&
			scale === 1 &&
			layerScale === scale &&
			computedStyle.borderRadius === '0px';
		// The isolated layer is initially transparent. Its root must sample the
		// paint behind the plane before filtering in local coordinates.
		const projectedBackdrop =
			hasBackdrop &&
			!fullLayer.projectedRect &&
			(planeBackdrop || maskedBackdrop)
				? {
						element,
						canvas: context.canvas,
						parent: rasterParent,
						origin: fullLayer.backdropOrigin ?? null,
						rect: layerRect,
						matrix: totalMatrix,
					}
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

		// A clip or blend acts on the reduced cover crop. Painted or rounded
		// wrappers use their own layer instead.
		const unitPhoto =
			is3DPrecomposition &&
			scale === 1 &&
			layerScale === 1 &&
			totalMatrix.m34 !== 0 &&
			!filter &&
			!photoMask &&
			!hasBackdrop &&
			(computedStyle.clipPath.startsWith('polygon(') ||
				(precompositing.needsBlendMode &&
					/Chrome\/|Chromium\//.test(navigator.userAgent) &&
					getBitmapDensity(element, computedStyle, rasterDimensions) !==
						null) ||
				(frontFacingCover &&
					/Chrome\/|Chromium\//.test(navigator.userAgent))) &&
			computedStyle.backgroundColor === 'rgba(0, 0, 0, 0)' &&
			computedStyle.backgroundImage === 'none' &&
			computedStyle.borderWidth === '0px' &&
			computedStyle.borderRadius === '0px' &&
			element.childElementCount === 1 &&
			element.firstElementChild instanceof HTMLImageElement
				? element.firstElementChild
				: null;
		const projectedPhoto = useBitmap && coverImage ? coverImage : unitPhoto;
		const capture = async (cutout: DOMRect) => {
			internalState.rasterImageLoaderState.signal?.throwIfAborted();
			const sourceContext = await createLayer({
				cssFilterSurface: cssFilter !== null,
				transparent: true,
				cutout: plane?.toLayout(cutout) ?? cutout,
				element,
				logLevel,
				internalState:
					projectedPhoto ||
					internalState.projectedPhoto ||
					filter ||
					opacityCanvas ||
					filterRoot !== internalState.filterRoot ||
					softwareOrigin ||
					flatProjection ||
					internalState.flatProjection ||
					generatedOpacity ||
					textMaskLayer ||
					generatedHostMatrix ||
					projectedBackdrop ||
					!internalState.layoutTranslation.scrollRoot ||
					outer.x ||
					outer.y ||
					scaledPivot ||
					rotatedPivot ||
					rotatedTop !== internalState.textPivotY ||
					offsetX !== internalState.textPivotOffsetX ||
					offsetY !== internalState.textPivotOffsetY ||
					pivot ||
					plane ||
					origin ||
					textAncestorY !== internalState.textAncestorY ||
					translatedTextLayer !== internalState.translatedTextLayer ||
					hasTextEffect !== internalState.hasTextEffect ||
					(disableTextSnap && !internalState.disableTextSnap)
						? {
								...internalState,
								filterRoot,
								hasTextEffect,
								translatedTextLayer,
								disableTextSnap,
								projectedBackdrop,
								flatProjection,
								generatedHostMatrix,
								textMaskLayer,
								// Floats outside this paint layer can still affect its line breaks.
								layoutRoot: internalState.layoutRoot ?? rootElement,
								filteredLayer: filter ? element : null,
								// SVG roots can retain a stylesheet clip on the source canvas.
								// Only skip clips reapplied to the completed filter layer.
								promotedClip:
									filter && precompositing.needsSvgClip ? element : null,
								generatedOpacity,
								zoomedCanvas: opacityCanvas,
								projectedPhoto,
								rotatedCanvas: rotatedClip ? element.firstElementChild : null,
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
										? rebaseProjectedOrigin(element, cutout, origin)
										: null),
								textAncestorY,
								textPivotY,
								rotatedTextLayer:
									rotatedPivot || internalState.rotatedTextLayer,
								textPivotRoot:
									pivot || rotatedTop !== internalState.textPivotY
										? element
										: internalState.textPivotRoot,
								textPivotOffsetX: offsetX,
								textPivotOffsetY: offsetY,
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
			// The projected quad clips to its own edges. Keep the original
			// layer for overflow, masks, filters and planes crossing the camera.
			const x = rasterDimensions.left - layerRect.left;
			const y = rasterDimensions.top - layerRect.top;
			const {width, height} = rasterDimensions;
			// A projected canvas can use the backing store even if the viewport
			// clips the temporary layer. The quad itself clips the original bitmap.
			const directBitmap =
				element instanceof HTMLCanvasElement &&
				(totalMatrix.m13 !== 0 || totalMatrix.m23 !== 0) &&
				[width, height, rasterDimensions.x, rasterDimensions.y].every(
					Number.isInteger,
				)
					? getProjectedCanvas(
							element,
							computedStyle,
							rasterDimensions,
							internalState.visibility,
						)
					: null;
			if (
				!hidden &&
				!preserve3d &&
				!needsGroup &&
				!filter &&
				opacity === 1 &&
				!precompositing.needsMaskImage &&
				scale === 1 &&
				layerScale === 1 &&
				context.filter === 'none' &&
				/Chrome\/|Chromium\//.test(navigator.userAgent) &&
				navigator.gpu &&
				!hasHardImageEdges() &&
				rasterDimensions.left * totalMatrix.m14 +
					rasterDimensions.top * totalMatrix.m24 +
					totalMatrix.m44 +
					Math.min(0, width * totalMatrix.m14) +
					Math.min(0, height * totalMatrix.m24) >
					0 &&
				(directBitmap ||
					((totalMatrix.m14 !== 0 || totalMatrix.m24 !== 0) &&
						element instanceof HTMLDivElement &&
						element.hasChildNodes() &&
						isPlainBox(element, computedStyle) &&
						[x, y, width, height].every(Number.isInteger) &&
						width > 0 &&
						height > 0 &&
						x >= 0 &&
						y >= 0 &&
						x + width <= drawable.width &&
						y + height <= drawable.height &&
						(computedStyle.overflow === 'hidden' ||
							(computedStyle.overflow === 'visible' &&
								x === y &&
								x === parseFloat(computedStyle.outlineWidth) &&
								hasEmptyOutlinePadding(drawable, rasterDimensions, x)))))
			) {
				const projection =
					directBitmap ??
					getProjectedCanvas(
						element,
						computedStyle,
						rasterDimensions,
						internalState.visibility,
					);
				if (
					await internalState.projectedFill.draw(context, [
						{
							color:
								projection && computedStyle.backgroundColor.startsWith('rgb(')
									? computedStyle.backgroundColor
									: null,
							texture: projection
								? {canvas: projection.canvas, x: 0, y: 0}
								: {canvas: drawable, x, y},
							matrix: new DOMMatrix()
								.translate(-rasterParent.x, -rasterParent.y)
								.multiply(totalMatrix)
								.translate(
									rasterDimensions.x + (projection?.bitmap.x ?? 0),
									rasterDimensions.y + (projection?.bitmap.y ?? 0),
								)
								.scale(
									projection
										? projection.bitmap.width / projection.canvas.width
										: 1,
									projection
										? projection.bitmap.height / projection.canvas.height
										: 1,
								),
							dimensions:
								projection?.source ?? new DOMRect(0, 0, width, height),
							opacity: 1,
							sampleThinStrip: false,
						},
					])
				) {
					internalState.addPrecompose({
						canvasWidth: layerRect.width,
						canvasHeight: layerRect.height,
					});
					if (waitForPageResponsiveness !== null)
						await waitForPageResponsiveness();
					return {type: 'skip-children'};
				}
			}

			using shadow = shadowInput
				? projectedShadow({
						matrix: totalMatrix,
						input: shadowInput,
						viewport: hasHardImageEdges()
							? null
							: internalState.getShadowViewport(),
						dimensions: rasterDimensions,
						layerRect,
						layerScale,
						scale,
						canvas: drawable,
					})
				: null;
			const t = handle3dTransform({
				matrix: totalMatrix,
				sourceRect: shadow?.rect ?? layerRect,
				tempCanvas: shadow?.canvas ?? drawable,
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
			// The scaled opacity surface already spans complete device pixels.
			// Mapping it through the fractional layer width can resample the mask.
			if (
				textMaskLayer &&
				layerPixelWidth === drawable.width &&
				layerPixelHeight === drawable.height
			) {
				context.resetTransform();
				context.drawImage(
					drawable,
					Math.round(
						(destinationRect.left * totalMatrix.a +
							totalMatrix.e -
							parentRect.x) *
							scale,
					),
					Math.round(
						(destinationRect.top * totalMatrix.d +
							totalMatrix.f -
							parentRect.y) *
							scale,
					),
				);
				return;
			}

			const left = destinationRect.left - rasterParent.x * parentOffsetScale;
			const top = destinationRect.top - rasterParent.y * parentOffsetScale;
			if (
				opacityCanvas &&
				!precompositing.needsMaskImage &&
				layerPixelWidth === drawable.width &&
				layerPixelHeight === drawable.height &&
				drawZoomedOpacityGroup(context, drawable, {
					left,
					top,
					projection: totalMatrix,
				})
			)
				return;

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
					rasterizeInDeviceSpace ||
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
							textAncestorY !== internalState.textAncestorY ||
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
					preserveOrigin: null,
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
			// A projected bitmap has already been resampled to the destination grid.
			context.drawImage(
				drawable,
				0,
				0,
				oversizedPlane ? drawable.width : (layerPixelWidth ?? drawable.width),
				oversizedPlane
					? drawable.height
					: (layerPixelHeight ?? drawable.height),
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
		if (
			precompositing.needsBlendMode &&
			computedStyle.backdropFilter?.startsWith('blur(') &&
			!hidden &&
			opacity === 1 &&
			!precompositing.needsMaskImage &&
			!precompositing.needsSvgClip &&
			!precompositing.needsFilterPrecompositing &&
			computedStyle.borderRadius === '0px' &&
			computedStyle.clipPath === 'none' &&
			computedStyle.maskImage === 'none' &&
			computedStyle.filter === 'none' &&
			internalState.backdropRoot?.element !== element &&
			!is3DPrecomposition &&
			totalMatrix.isIdentity &&
			scale === 1 &&
			context.globalAlpha === 1 &&
			context.globalCompositeOperation === 'source-over' &&
			context.filter === 'none' &&
			/Chrome\/|Chromium\//.test(navigator.userAgent)
		) {
			// Chromium filters the destination before blending the isolated foreground.
			const box = transforms.snapGradientBox(
				new DOMRect(
					dimensions.left - parentRect.left,
					dimensions.top - parentRect.top,
					dimensions.width,
					dimensions.height,
				),
				parentRect,
				internalState.layoutTranslation,
			);
			const left = Math.max(0, box.left);
			const top = Math.max(0, box.top);
			await drawBackdropBlur({
				context,
				ownerDocument: element.ownerDocument,
				filter: scalePixelLengths(
					computedStyle.backdropFilter,
					element.currentCSSZoom ?? 1,
				),
				radius: 0,
				tint: 'rgba(0, 0, 0, 0)',
				border: null,
				shadow: null,
				paintCaption: null,
				plane: null,
				enlarged: false,
				roundedBox: null,
				colorState: internalState,
				scale,
				left,
				top,
				width: Math.min(context.canvas.width, box.right) - left,
				height: Math.min(context.canvas.height, box.bottom) - top,
			});
		}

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

		if (
			filter &&
			!cssFilter &&
			(element.currentCSSZoom ?? 1) === 1 &&
			!is3DPrecomposition &&
			scale === 1 &&
			totalMatrix.b === 0 &&
			totalMatrix.c === 0 &&
			totalMatrix.a !== totalMatrix.d &&
			totalMatrix.a >= 1 &&
			totalMatrix.d >= 1 &&
			// Check the painted edges. Decimal CSS scales such as 1.2 are
			// stored at float precision, even for a whole-pixel output size.
			[
				dimensions.left * totalMatrix.a + totalMatrix.e - parentRect.x,
				dimensions.top * totalMatrix.d + totalMatrix.f - parentRect.y,
				Math.fround(dimensions.width * totalMatrix.a),
				Math.fround(dimensions.height * totalMatrix.d),
				dimensions.left,
				dimensions.top,
				dimensions.width,
				dimensions.height,
			].every(Number.isInteger) &&
			!precompositing.needsMaskImage &&
			hasPixelAlignedShadow(filter, totalMatrix) &&
			isSingleBackgroundFill(element, computedStyle)
		) {
			// Replicate whole pixels for a sharp rectangle and its offset copy.
			// Bilinear sampling blends both edges into the transparent filter padding.
			const smoothing = context.imageSmoothingEnabled;
			try {
				context.imageSmoothingEnabled = false;
				drawPrecomposedCanvas();
			} finally {
				context.imageSmoothingEnabled = smoothing;
			}
		} else if (
			fullLayer.projectedRect &&
			totalMatrix.m44 === 1 &&
			!(depth && hasHardImageEdges())
		) {
			// Chrome samples an explicitly scaled layer with finer interpolation
			// than a layer enlarged by perspective division at the same zoom.
			// Software Chrome uses the lower-precision sampler for depth shear.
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
			const {rect: solidRect, color} = flatProjection.solid;
			const box = transformDOMRect({rect: solidRect, matrix: totalMatrix});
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
	// A text mask starts a separate glyph walk at the clip host. Preserve
	// the same scaled origin and baseline correction as the foreground.
	const scaledMaskPivot =
		computedStyle.backgroundClip.includes('text') &&
		(unitTransform ||
			(totalMatrix.is2D &&
				totalMatrix.a !== 0 &&
				totalMatrix.d > 0 &&
				totalMatrix.d !== 1 &&
				totalMatrix.b === 0 &&
				totalMatrix.c === 0)) &&
		scale === 1 &&
		!internalState.disableTextSnap
			? transforms.getScaledTextOrigin(internalState.textPivotY)
			: null;
	// A rotated mask starts a new walk without the host rotation. Keep
	// the glyph baseline relative to the same host as the foreground stroke.
	const maskPivot =
		scaledMaskPivot ??
		(computedStyle.backgroundClip.includes('text') &&
		scale === 1 &&
		totalMatrix.is2D &&
		(totalMatrix.b || totalMatrix.c) &&
		internalState.textPivotY === null &&
		!internalState.disableTextSnap &&
		/Chrome\/|Chromium\//.test(
			element.ownerDocument.defaultView?.navigator.userAgent ?? '',
		)
			? {top: dimensions.top, offset: 0}
			: null);
	let paintMatrix = totalMatrix;
	if (maskPivot && !scaledMaskPivot) {
		const snapped = transforms.snapGradientBox(
			dimensions,
			new DOMRect(),
			internalState.layoutTranslation,
		);
		paintMatrix = DOMMatrix.fromMatrix(totalMatrix);
		paintMatrix.e += snapped.left - dimensions.left;
		paintMatrix.f += snapped.top - dimensions.top;
	}

	// Snap in the image's own layout space before composing ancestor
	// transforms. The rounded clip, background and bitmap share this geometry.
	const snappedCover =
		scale === 1 &&
		element instanceof HTMLImageElement &&
		canSnapCover({
			image: element,
			style: computedStyle,
			box: dimensions,
			matrix: totalMatrix,
			context,
		});
	// A fitted canvas uses the same pre-transform origin for its crop and its clip.
	const snappedCanvas =
		canvasGeometry !== null &&
		element instanceof HTMLCanvasElement &&
		computedStyle.objectFit !== 'fill';
	// Chromium aligns the layout origin before applying transforms. Snap
	// the rounded fill and its pivot together, preserving CSS translation.
	const snapRounded =
		inherited.x === 0 &&
		inherited.y === 0 &&
		scale === 1 &&
		computedStyle.transform !== 'none' &&
		totalMatrix.is2D &&
		!element.hasChildNodes() &&
		computedStyle.borderRadius !== '0px' &&
		computedStyle.backgroundColor.startsWith('rgb(') &&
		opacity === 1 &&
		computedStyle.filter === 'none' &&
		computedStyle.maskImage === 'none' &&
		Number.isInteger(dimensions.width) &&
		Number.isInteger(dimensions.height) &&
		hasPlainBoxPaint(element, computedStyle) &&
		!hasGeneratedBoxes(element) &&
		!origin &&
		/Chrome\/|Chromium\//.test(navigator.userAgent);
	const alignedGeometry =
		snappedCover || snapRounded
			? transforms.getProjectedFillGeometry(null)
			: null;
	if (alignedGeometry) {
		rect.x = alignedGeometry.dimensions.x - parentRect.x;
		rect.y = alignedGeometry.dimensions.y - parentRect.y;
	}

	const getBackdropState = (tinted: boolean) => {
		const outer = transforms.getOuterTranslation(origin);
		// Each new transform walk must include translations above the panel.
		return {
			...internalState,
			disableTextSnap:
				internalState.disableTextSnap ||
				!transforms.canSnapLayer(scale > 1, internalState.translatedTextLayer),
			backdropRoot: {
				element,
				tinted,
				// The clip is measured in viewport coordinates before the child cutout.
				snapClip: (box: DOMRect) =>
					transforms.snapGradientBox(
						box,
						new DOMRect(),
						internalState.layoutTranslation,
						origin,
					),
			},
			textAncestorY:
				internalState.textAncestorY + transforms.getTextAncestorY(),
			layoutTranslation: {
				scrollRoot: internalState.layoutTranslation.scrollRoot ?? rootElement,
				x: internalState.layoutTranslation.x + outer.x,
				y: internalState.layoutTranslation.y + outer.y,
			},
		};
	};

	const {cleanupAfterChildren, backdrop} = await drawElement({
		encloseCanvas:
			canvasGeometry !== null && hasMatchingCanvasClip(element, transforms),
		inlineFragments: transforms.inlineFragments,
		getBackdropState,
		waitForPageResponsiveness,
		shadowBox: shadowBox?.draw ?? null,
		rect,
		computedStyle,
		context,
		draw:
			draw ??
			drawDomElement(
				element,
				internalState,
				snappedCover ||
					snappedCanvas ||
					(element === internalState.rotatedCanvas &&
						computedStyle.objectFit !== 'fill'),
				snappedCanvas ? transforms.dimensions : null,
				snappedCanvas && transforms.hasCanvasParentZoom(),
			),
		drawContent: drawContent
			? (args) =>
					drawContent({
						...args,
						getTextMatrix: () => transforms.getTextMatrix(origin),
						getVerticalTextTranslation: transforms.getVerticalTextTranslation,
					})
			: null,
		totalMatrix: alignedGeometry?.matrix ?? paintMatrix,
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
		// element. Keep the outer scroll root so each glyph can exclude
		// scroll containers it escapes through sticky or fixed positioning.
		internalState: computedStyle.backgroundClip.includes('text')
			? {
					...internalState,
					layoutTranslation: {
						...internalState.layoutTranslation,
						scrollRoot:
							internalState.layoutTranslation.scrollRoot ?? rootElement,
					},
					hasTextEffect: true,
					textPivotRoot: maskPivot ? element : internalState.textPivotRoot,
					textPivotY: maskPivot?.top ?? internalState.textPivotY,
					...localTextOffset(
						totalMatrix,
						internalState,
						maskPivot?.offset ?? 0,
					),
					translatedTextLayer: transforms.translatedLayer(
						internalState.translatedTextLayer,
					),
					disableTextSnap:
						internalState.disableTextSnap ||
						!transforms.canSnapLayer(
							scale > 1,
							internalState.translatedTextLayer,
						),
					textAncestorY:
						internalState.textAncestorY +
						(maskPivot ? 0 : transforms.getTextAncestorY()),
				}
			: internalState,
		scale,
		hidden,
	});

	if (backdrop === 'painted') return {type: 'captured-subtree'};
	if (backdrop) {
		const layer = await createLayer({
			element,
			cutout: backdrop,
			transparent: true,
			cssFilterSurface: false,
			logLevel,
			internalState: getBackdropState(false),
			onlyBackgroundClipText: false,
			scale,
			waitForPageResponsiveness,
			onlyRoot: false,
		});
		context.save();
		try {
			context.resetTransform();
			context.drawImage(
				layer.canvas,
				Math.round((backdrop.x - parentRect.x) * scale),
				Math.round((backdrop.y - parentRect.y) * scale),
			);
		} finally {
			context.restore();
			layer.canvas.width = 0;
		}

		return {type: 'captured-subtree'};
	}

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
