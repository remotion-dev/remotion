import {splitAtTopLevel} from './background-image-rect';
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
	transforms: Pick<Transforms, 'hasMatrixTranslation'> | null,
) =>
	(style.objectFit === 'fill' ||
		(transforms !== null &&
			(style.objectFit === 'cover' || style.objectFit === 'contain') &&
			!transforms.hasMatrixTranslation())) &&
	/^-?[\d.]+% -?[\d.]+%$/.test(style.objectPosition) &&
	style.padding === '0px' &&
	style.borderWidth === '0px';

const hasGeneratedContent = (element: Element) =>
	getComputedStyle(element, '::before').content !== 'none' ||
	getComputedStyle(element, '::after').content !== 'none';

// A flat overlay shares the video's paint surface. Text or a filter can
// change how Chromium samples the underlying bitmap.
const hasSimpleOverlay = (host: Element) => {
	if (
		host.childNodes.length !== 2 ||
		!(host.firstChild instanceof HTMLCanvasElement)
	)
		return false;
	const overlay = host.lastChild;
	if (
		!(overlay instanceof HTMLDivElement) ||
		overlay.hasChildNodes() ||
		overlay.shadowRoot
	)
		return false;
	const style = getComputedStyle(overlay);
	return (
		style.position === 'absolute' &&
		(style.backgroundImage === 'none' ||
			(style.backgroundImage.startsWith('linear-gradient(') &&
				splitAtTopLevel(style.backgroundImage, ',').length === 1)) &&
		style.transform === 'none' &&
		style.translate === 'none' &&
		style.scale === 'none' &&
		style.rotate === 'none' &&
		style.filter === 'none' &&
		style.backdropFilter === 'none' &&
		style.clipPath === 'none' &&
		style.maskImage === 'none' &&
		style.mixBlendMode === 'normal' &&
		style.willChange === 'auto' &&
		!hasGeneratedContent(overlay)
	);
};

// A zoomed opacity group rasterizes its children in a separate canvas.
// Keep the layout origin of a lone bitmap even through plain wrappers.
export const findCanvas = (
	root: Element,
	transforms: Pick<Transforms, 'hasMatrixTranslation'> | null,
	scope: 'direct' | 'wrapped' = transforms === null ? 'wrapped' : 'direct',
): HTMLCanvasElement | null => {
	const overlayHost =
		scope === 'wrapped' && transforms && hasSimpleOverlay(root) ? root : null;
	let node = root;
	while (node.childNodes.length === 1 || node === overlayHost) {
		const child = node.firstElementChild;
		if (!child) return null;
		if (scope === 'direct' && !(child instanceof HTMLCanvasElement))
			return null;
		const style = getComputedStyle(child);
		if (
			style.opacity !== '1' ||
			style.transform !== 'none' ||
			style.scale !== 'none' ||
			style.translate !== 'none' ||
			style.rotate !== 'none' ||
			style.filter !== 'none' ||
			style.maskImage !== 'none' ||
			style.mixBlendMode !== 'normal' ||
			style.clipPath !== 'none' ||
			style.isolation !== 'auto' ||
			(child.currentCSSZoom ?? 1) !== 1
		)
			return null;

		if (child instanceof HTMLCanvasElement) {
			return canZoomCanvas(style, transforms) &&
				parseFloat(style.width) >= 1 &&
				parseFloat(style.height) >= 1 &&
				child.getClientRects().length > 0
				? child
				: null;
		}

		if (!isPlainBox(child, style) || !isColorTransparent(style.backgroundColor))
			return null;
		// A clipped bitmap can inherit the painted zoom through layout-only
		// wrappers. A new clip or generated content can change its surface.
		if (
			transforms &&
			(style.overflow !== 'visible' ||
				style.contain !== 'none' ||
				style.offsetPath !== 'none' ||
				hasGeneratedContent(child))
		)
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
	if (!inherited && (scale !== 1 || !totalMatrix.is2D || (!rotated && !zoom)))
		return null;
	if (
		(element.currentCSSZoom ?? 1) !== 1 ||
		!/Chrome\/|Chromium\//.test(
			element.ownerDocument.defaultView?.navigator.userAgent ?? '',
		)
	)
		return null;

	let opacityCanvas: HTMLCanvasElement | null = null;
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
		opacityCanvas = findCanvas(element, null);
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
	} else if (
		(style.overflow !== 'hidden' &&
			style.overflowX !== 'clip' &&
			style.overflowY !== 'clip') ||
		!(
			canApplyOverflowClip(
				element,
				style,
				style.overflowX === 'visible' ? style.overflowY : style.overflowX,
			) && findCanvas(element, transforms)
		)
	)
		return null;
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
	if (opacityCanvas)
		return {
			matrix,
			dimensions: precompositing.needsMaskImage ? dimensions : box,
			opacityCanvas,
		};

	// Chromium rounds the bitmap size independently of its layout origin.
	// Use that same size for a matching clip to avoid losing a row or column.
	if (dimensions === box || element instanceof HTMLCanvasElement) {
		return {matrix, dimensions, opacityCanvas: null};
	}

	if (!Number.isInteger(box.width) || !Number.isInteger(box.height)) {
		const child = element.firstElementChild;
		if (child instanceof HTMLCanvasElement) {
			const bitmap = child.getBoundingClientRect();
			if (
				bitmap.left === box.left &&
				bitmap.top === box.top &&
				bitmap.width === box.width &&
				bitmap.height === box.height
			) {
				return {matrix, dimensions, opacityCanvas: null};
			}
		}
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

	return {matrix, dimensions, opacityCanvas: null};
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
			scale: 1,
			generated: false,
			projection,
		});
	} finally {
		context.setTransform(matrix);
	}
};

// The bitmap already supplies fractional edge coverage. A second clip
// through its pixel centers can discard a partially painted row or column.
export const hasMatchingCanvasClip = (
	element: Element,
	transforms: Transforms,
) => {
	const {computedStyle: style, totalMatrix, dimensions: box} = transforms;
	if (
		totalMatrix.a <= 1 ||
		totalMatrix.a >= 2 ||
		(style.overflow !== 'hidden' && style.overflow !== 'clip') ||
		style.borderRadius !== '0px' ||
		style.padding !== '0px' ||
		style.borderWidth !== '0px' ||
		style.opacity !== '1' ||
		element.childNodes.length !== 1
	)
		return false;
	const canvas = element.firstElementChild;
	if (!(canvas instanceof HTMLCanvasElement)) return false;
	const child = getComputedStyle(canvas);
	if (
		// A cover crop can extend past the clip even without a painted backing.
		(child.objectFit !== 'cover' &&
			(child.objectFit !== 'contain' ||
				isColorTransparent(style.backgroundColor))) ||
		child.boxShadow !== 'none' ||
		child.outlineStyle !== 'none' ||
		child.imageRendering !== 'auto'
	)
		return false;
	const bitmap = canvas.getBoundingClientRect();
	return (
		bitmap.left === box.left &&
		bitmap.top === box.top &&
		bitmap.width === box.width &&
		bitmap.height === box.height
	);
};

// A rotated overflow clip groups the bitmap with rounded corners or a
// painted overlay. Accelerated Chromium samples lone rectangular canvases directly.
export const groupsRotatedCanvas = (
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
		return false;
	const canvas = element.firstElementChild;
	if (!(canvas instanceof HTMLCanvasElement) || element.childElementCount > 2)
		return false;
	const bitmap = getComputedStyle(canvas);
	if (
		!canZoomCanvas(bitmap, transforms) ||
		bitmap.transform !== 'none' ||
		bitmap.opacity !== '1' ||
		bitmap.filter !== 'none' ||
		bitmap.backdropFilter !== 'none' ||
		bitmap.mixBlendMode !== 'normal'
	)
		return false;
	const overlay = canvas.nextElementSibling;
	if (!overlay) {
		if (style.borderRadius === '0px') return hasHardImageEdges();
		// drawRoundedCanvas already handles a downsampled bitmap on this grid.
		const box = transforms.dimensions;
		return !(
			canvas.width > box.width &&
			canvas.height > box.height &&
			[box.x, box.y, box.width, box.height].every(Number.isInteger)
		);
	}

	const paint = getComputedStyle(overlay);
	return (
		paint.position === 'absolute' &&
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
	);
};
