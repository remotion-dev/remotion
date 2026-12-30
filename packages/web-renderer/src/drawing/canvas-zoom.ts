import type {calculateTransforms} from './calculate-transforms';
import {isColorTransparent} from './get-background-fill';
import {hasHardImageEdges} from './has-hard-image-edges';
import {hasTranslatedBounds} from './has-translated-bounds';
import {drawOpacityGroup, isPlainBox} from './opacity';
import {canApplyOverflowClip} from './overflow-clip';

type Transforms = ReturnType<typeof calculateTransforms>;

// Cover and contain use a percentage of the space left after fitting.
const canZoomCanvas = (
	style: CSSStyleDeclaration,
	transforms: Transforms | null,
) =>
	(style.objectFit === 'fill' ||
		(transforms !== null &&
			(style.objectFit === 'cover' || style.objectFit === 'contain') &&
			!transforms.hasMatrixTranslation())) &&
	/^-?[\d.]+% -?[\d.]+%$/.test(style.objectPosition) &&
	style.padding === '0px' &&
	style.borderWidth === '0px';

const sharesTransform = (child: Element, style: CSSStyleDeclaration) =>
	style.opacity === '1' &&
	style.transform === 'none' &&
	style.scale === 'none' &&
	style.translate === 'none' &&
	style.rotate === 'none' &&
	style.offsetPath === 'none' &&
	style.filter === 'none' &&
	style.backdropFilter === 'none' &&
	style.maskImage === 'none' &&
	style.mixBlendMode === 'normal' &&
	style.clipPath === 'none' &&
	style.isolation === 'auto' &&
	(child.currentCSSZoom ?? 1) === 1;

// An isolated group can inherit a single bitmap's transform through plain wrappers.
const findOpacityCanvas = (root: Element): HTMLCanvasElement | null => {
	let node = root;
	while (node.childNodes.length === 1) {
		const child = node.firstElementChild;
		if (!child) return null;
		const style = getComputedStyle(child);
		if (!sharesTransform(child, style)) return null;
		if (child instanceof HTMLCanvasElement) {
			return canZoomCanvas(style, null) &&
				child.getClientRects().length > 0 &&
				parseFloat(style.width) >= 1 &&
				parseFloat(style.height) >= 1
				? child
				: null;
		}

		if (!isPlainBox(child, style) || !isColorTransparent(style.backgroundColor))
			return null;
		node = child;
	}

	return null;
};

export const getCanvasZoom = (
	element: Element,
	transforms: Transforms,
	scale: number,
	zoomedCanvas: HTMLCanvasElement | null,
) => {
	const {
		totalMatrix,
		computedStyle: style,
		opacity,
		precompositing,
		dimensions: box,
	} = transforms;
	// The opacity pass restarts the transform walk. Its clip and bitmap still share the zoom.
	const inherited =
		zoomedCanvas !== null &&
		(zoomedCanvas === element || element.contains(zoomedCanvas)) &&
		totalMatrix.isIdentity;
	// Rotation also paints the bitmap at a snapped layout origin. Keep
	// translations in the transform, including for reflected rotations.
	const rotated =
		(!precompositing.needsPrecompositing || precompositing.needsMaskImage) &&
		totalMatrix.b !== 0 &&
		((totalMatrix.b === -totalMatrix.c && totalMatrix.a === totalMatrix.d) ||
			(totalMatrix.b === totalMatrix.c && totalMatrix.a === -totalMatrix.d));
	const zoom =
		totalMatrix.a > 0 &&
		totalMatrix.a !== 1 &&
		totalMatrix.a === totalMatrix.d &&
		totalMatrix.b === 0 &&
		totalMatrix.c === 0;
	if (!inherited) {
		if (!totalMatrix.is2D || (!rotated && !zoom)) return null;
		if (scale !== 1) {
			// A fitted bitmap over paint shares its parent's raster scale,
			// including when exporting at several pixels per CSS pixel.
			if (
				!zoom ||
				!(element instanceof HTMLCanvasElement) ||
				(style.objectFit !== 'cover' && style.objectFit !== 'contain')
			)
				return null;
			const host = transforms.getCanvasZoomHost();
			if (!host || isColorTransparent(getComputedStyle(host).backgroundColor))
				return null;
		}
	}

	if (
		(element.currentCSSZoom ?? 1) !== 1 ||
		!/Chrome\/|Chromium\//.test(
			element.ownerDocument.defaultView?.navigator.userAgent ?? '',
		)
	)
		return null;

	let opacityCanvas: HTMLCanvasElement | null = null;
	let coversClip = false;
	let encloseCanvas: Set<HTMLCanvasElement> | null = null;
	if (precompositing.needsPrecompositing) {
		if (
			(precompositing.needsMaskImage
				? opacity !== 1 ||
					precompositing.needsMaskImage.type !== 'layers' ||
					precompositing.needsMaskImage.layers.length !== 1 ||
					precompositing.needsMaskImage.layers[0]?.type !== 'gradient'
				: opacity >= 1 || !precompositing.needsIsolation) ||
			precompositing.needsSvgClip ||
			precompositing.needsFilterPrecompositing ||
			precompositing.needsBlendMode
		)
			return null;
		// Isolation restarts the transform walk. Only fill can inherit that projection.
		opacityCanvas = findOpacityCanvas(element);
		if (
			!opacityCanvas ||
			style.backdropFilter !== 'none' ||
			style.backgroundImage !== 'none' ||
			style.boxShadow !== 'none' ||
			style.borderWidth !== '0px'
		)
			return null;
	} else if (element instanceof HTMLCanvasElement) {
		if (box.width < 1 || box.height < 1 || !canZoomCanvas(style, transforms))
			return null;
	} else if (inherited && style.borderRadius === '0px') {
		// Align the opacity host background even without an overflow clip.
		if (!element.getClientRects().length) return null;
	} else {
		if (
			(style.overflow !== 'hidden' &&
				style.overflowX !== 'clip' &&
				style.overflowY !== 'clip') ||
			!canApplyOverflowClip(
				element,
				style,
				style.overflowX === 'visible' ? style.overflowY : style.overflowX,
			)
		)
			return null;
		let hasCanvas = false;
		for (const child of element.querySelectorAll('canvas')) {
			let wrapper = child.parentElement;
			while (wrapper && wrapper !== element) {
				const outer = getComputedStyle(wrapper);
				if (
					!sharesTransform(wrapper, outer) ||
					outer.overflow !== 'visible' ||
					outer.backgroundImage !== 'none' ||
					!isColorTransparent(outer.backgroundColor)
				)
					break;
				wrapper = wrapper.parentElement;
			}

			if (wrapper !== element) continue;
			const paint = getComputedStyle(child);
			if (!sharesTransform(child, paint) || !canZoomCanvas(paint, transforms))
				continue;
			const bitmap = child.getBoundingClientRect();
			if (bitmap.width < 1 || bitmap.height < 1) continue;
			hasCanvas = true;
			if (
				bitmap.left !== box.left ||
				bitmap.top !== box.top ||
				bitmap.width !== box.width ||
				bitmap.height !== box.height
			)
				continue;
			coversClip = true;
			// Only this canvas supplies its own edge coverage. Other children
			// still clip to the original overflow rectangle.
			if (
				zoom &&
				totalMatrix.a > 1 &&
				totalMatrix.a < 2 &&
				(style.overflow === 'hidden' || style.overflow === 'clip') &&
				style.borderRadius === '0px' &&
				style.padding === '0px' &&
				style.borderWidth === '0px' &&
				style.opacity === '1' &&
				(paint.objectFit === 'cover' ||
					(paint.objectFit === 'contain' &&
						!isColorTransparent(style.backgroundColor))) &&
				paint.boxShadow === 'none' &&
				paint.outlineStyle === 'none' &&
				paint.imageRendering === 'auto'
			) {
				(encloseCanvas ??= new Set()).add(child);
			}
		}

		if (!hasCanvas) return null;
	}

	if (
		hasTranslatedBounds(element, {
			allowIdentityTransform: true,
			checkScroll: true,
		})
	)
		return null;

	// Snap a gradient mask with its bitmap before scaling. Opacity alone
	// preserves the host bounds because it has no mask to align.
	const {matrix, dimensions} = transforms.getProjectedFillGeometry(null);
	const geometry = {matrix, dimensions, encloseCanvas, opacityCanvas};
	if (dimensions === box) return geometry;
	if (opacityCanvas && !precompositing.needsMaskImage)
		return {...geometry, dimensions: box};
	// Replaced content snaps its size independently of the layer origin.
	// Keep a covering clip and gradient mask on that same bitmap grid.
	if (element instanceof HTMLCanvasElement || coversClip || opacityCanvas) {
		dimensions.width = Math.round(box.width);
		dimensions.height = Math.round(box.height);
		return geometry;
	}

	// Snap both clip edges independently. Rounding a fractional width
	// alone can expose the last column of an overflowing canvas.
	// Chromium preserves a one-pixel strip above four 1/64px layout units.
	dimensions.width = Math.max(
		box.width > 1 / 16 ? 1 : 0,
		Math.round(box.right) - Math.round(box.left),
	);
	dimensions.height = Math.max(
		box.height > 1 / 16 ? 1 : 0,
		Math.round(box.bottom) - Math.round(box.top),
	);

	return geometry;
};

export const drawZoomedOpacityGroup = (
	context: OffscreenCanvasRenderingContext2D,
	drawable: OffscreenCanvas,
	{left, top, projection}: {left: number; top: number; projection: DOMMatrix},
) => {
	// The layer is already at device resolution. Avoid resampling it.
	const matrix = context.getTransform();
	if (
		!matrix.is2D ||
		matrix.b !== 0 ||
		matrix.c !== 0 ||
		matrix.a <= 0 ||
		matrix.d <= 0
	)
		return false;
	context.resetTransform();
	try {
		return drawOpacityGroup(context, drawable, {
			left: Math.round(matrix.a * left + matrix.e),
			top: Math.round(matrix.d * top + matrix.f),
			projection,
		});
	} finally {
		context.setTransform(matrix);
	}
};

// A rotated overflow clip groups the bitmap with rounded corners or a
// painted overlay. Accelerated Chromium samples lone rectangular canvases directly.
export const getRotatedCanvas = (
	element: Element,
	transforms: Transforms,
	scale: number,
) => {
	const {computedStyle: style, totalMatrix: m, precompositing} = transforms;
	if (
		!m.b ||
		m.b !== -m.c ||
		m.a !== m.d ||
		!m.is2D ||
		scale !== 1 ||
		!transforms.ownTransformOnly ||
		Math.abs(Math.hypot(m.a, m.b) - 1) > 1e-6 ||
		precompositing.needsPrecompositing ||
		style.overflow !== 'hidden' ||
		style.opacity !== '1' ||
		style.borderWidth !== '0px' ||
		style.padding !== '0px' ||
		style.boxShadow !== 'none' ||
		style.clipPath !== 'none' ||
		style.backdropFilter !== 'none' ||
		!/Chrome\/|Chromium\//.test(
			element.ownerDocument.defaultView?.navigator.userAgent ?? '',
		)
	)
		return null;
	// A display:none child has no paint, even when it precedes the bitmap.
	const children = Array.from(element.children).filter(
		(child) => getComputedStyle(child).display !== 'none',
	);
	const [canvas, overlay] = children;
	if (!(canvas instanceof HTMLCanvasElement) || children.length > 2)
		return null;
	const bitmap = getComputedStyle(canvas);
	if (
		!canZoomCanvas(bitmap, transforms) ||
		bitmap.transform !== 'none' ||
		bitmap.opacity !== '1' ||
		bitmap.filter !== 'none' ||
		bitmap.backdropFilter !== 'none' ||
		bitmap.mixBlendMode !== 'normal'
	)
		return null;
	if (!overlay) {
		if (style.borderRadius === '0px')
			return hasHardImageEdges() ? canvas : null;
		// drawRoundedCanvas already handles a downsampled bitmap on this grid.
		const box = transforms.dimensions;
		return canvas.width > box.width &&
			canvas.height > box.height &&
			[box.x, box.y, box.width, box.height].every(Number.isInteger)
			? null
			: canvas;
	}

	const paint = getComputedStyle(overlay);
	return paint.position === 'absolute' &&
		paint.visibility === style.visibility &&
		paint.opacity === '1' &&
		paint.transform === 'none' &&
		paint.filter === 'none' &&
		// An isolated layer cannot sample the scene behind the card.
		paint.backdropFilter === 'none' &&
		!Array.from(overlay.querySelectorAll('*')).some(
			(child) => getComputedStyle(child).backdropFilter !== 'none',
		) &&
		paint.mixBlendMode === 'normal' &&
		!isColorTransparent(paint.backgroundColor) &&
		overlay.getClientRects().length > 0
		? canvas
		: null;
};
