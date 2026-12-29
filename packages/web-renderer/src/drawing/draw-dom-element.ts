import type {InternalState} from '../internal-state';
import {
	calculateObjectFit,
	getIntrinsicSize,
	isSvgImage,
	getVisibleOverflow,
	parseObjectFit,
} from './calculate-object-fit';
import {
	drawCroppedImage,
	drawPaintedZoom,
	drawRoundedCanvas,
	fitsCropBudget,
} from './draw-cropped-image';
import {drawFittedBitmap} from './draw-fitted-bitmap';
import {drawRotatedCanvas} from './draw-rotated-canvas';
import type {DrawFn} from './drawn-fn';
import {parseFilterOutsets} from './filter-outsets';
import {fitSvgIntoItsContainer} from './fit-svg-into-its-dimensions';
import {isColorTransparent} from './get-background-fill';
import {getContentBox} from './get-padding-box';
import {hasHardImageEdges} from './has-hard-image-edges';
import {hasTranslatedBounds} from './has-translated-bounds';
import {projectedGridOffset} from './projected-grid-offset';
import {turnSvgIntoDrawable} from './turn-svg-into-drawable';

const getReadableImageError = (
	err: unknown,
	node: HTMLImageElement,
): Error | null => {
	if (!(err instanceof DOMException)) {
		return null;
	}

	if (err.name === 'SecurityError') {
		return new Error(
			`Could not draw image with src="${node.src}" to canvas: ` +
				`The image is tainted due to CORS restrictions. ` +
				`The server hosting this image must respond with the "Access-Control-Allow-Origin" header. ` +
				`See: https://remotion.dev/docs/client-side-rendering/migration`,
		);
	}

	if (err.name === 'InvalidStateError') {
		return new Error(
			`Could not draw image with src="${node.src}" to canvas: ` +
				`The image is in a broken state. ` +
				`This usually means the image failed to load - check that the URL is valid and accessible.`,
		);
	}

	return null;
};

const drawImageThroughReadbackCanvas = ({
	drawable,
	fitted,
	context,
}: {
	drawable: HTMLImageElement;
	fitted: ReturnType<typeof fitSvgIntoItsContainer>;
	context: OffscreenCanvasRenderingContext2D;
}) => {
	const {width, height} = context.canvas;
	if (
		context.globalCompositeOperation !== 'source-over' ||
		width <= 0 ||
		height <= 0
	) {
		return false;
	}

	const transform = context.getTransform();
	let left = 0;
	let top = 0;
	let right = width;
	let bottom = height;
	// Effects can paint outside the image's transformed rectangle. Keep their
	// existing full-surface transfer until their paint bounds are known.
	if (
		(typeof context.filter !== 'string' || context.filter === 'none') &&
		(context.shadowColor === 'rgba(0, 0, 0, 0)' ||
			context.shadowColor === 'transparent')
	) {
		const corners = [
			[fitted.left, fitted.top],
			[fitted.left + fitted.width, fitted.top],
			[fitted.left, fitted.top + fitted.height],
			[fitted.left + fitted.width, fitted.top + fitted.height],
		].map(([x, y]) => ({
			x: transform.a * x + transform.c * y + transform.e,
			y: transform.b * x + transform.d * y + transform.f,
		}));
		if (
			corners.every(
				(point) => Number.isFinite(point.x) && Number.isFinite(point.y),
			)
		) {
			left = Math.max(
				0,
				Math.min(
					width,
					Math.floor(Math.min(...corners.map((point) => point.x))),
				),
			);
			top = Math.max(
				0,
				Math.min(
					height,
					Math.floor(Math.min(...corners.map((point) => point.y))),
				),
			);
			right = Math.min(
				width,
				Math.max(0, Math.ceil(Math.max(...corners.map((point) => point.x)))),
			);
			bottom = Math.min(
				height,
				Math.max(0, Math.ceil(Math.max(...corners.map((point) => point.y)))),
			);
		}
	}

	if (right <= left || bottom <= top) return true;

	const scratchWidth = right - left;
	const scratchHeight = bottom - top;
	if (
		scratchWidth > 16384 ||
		scratchHeight > 16384 ||
		scratchWidth * scratchHeight > 16 * 1024 ** 2
	) {
		return false;
	}

	const scratch = new OffscreenCanvas(scratchWidth, scratchHeight);
	try {
		const readbackContext = scratch.getContext('2d', {
			alpha: true,
			willReadFrequently: true,
		});
		if (!readbackContext) return false;
		readbackContext.drawImage(
			context.canvas,
			left,
			top,
			scratchWidth,
			scratchHeight,
			0,
			0,
			scratchWidth,
			scratchHeight,
		);
		readbackContext.setTransform(
			transform.a,
			transform.b,
			transform.c,
			transform.d,
			transform.e - left,
			transform.f - top,
		);
		readbackContext.globalAlpha = context.globalAlpha;
		readbackContext.filter = context.filter;
		readbackContext.shadowColor = context.shadowColor;
		readbackContext.shadowBlur = context.shadowBlur;
		readbackContext.shadowOffsetX = context.shadowOffsetX;
		readbackContext.shadowOffsetY = context.shadowOffsetY;
		readbackContext.drawImage(
			drawable,
			fitted.left,
			fitted.top,
			fitted.width,
			fitted.height,
		);
		context.save();
		try {
			context.resetTransform();
			const copyBounds = new Path2D();
			copyBounds.rect(left, top, scratchWidth, scratchHeight);
			context.clip(copyBounds);
			context.globalCompositeOperation = 'copy';
			context.globalAlpha = 1;
			context.filter = 'none';
			context.shadowColor = 'transparent';
			context.drawImage(scratch, left, top);
		} finally {
			context.restore();
		}

		return true;
	} finally {
		scratch.width = 0;
		scratch.height = 0;
	}
};

/**
 * Draw an SVG element using "contain" behavior (the default for SVGs).
 */
const drawSvg = ({
	readback,
	drawable,
	dimensions,
	contextToDraw,
}: {
	readback: boolean;
	drawable: HTMLImageElement;
	dimensions: DOMRect;
	contextToDraw: OffscreenCanvasRenderingContext2D;
}) => {
	const fitted = fitSvgIntoItsContainer({
		containerSize: dimensions,
		elementSize: {
			width: drawable.width,
			height: drawable.height,
		},
	});
	if (
		readback &&
		drawImageThroughReadbackCanvas({
			drawable,
			fitted,
			context: contextToDraw,
		})
	)
		return;

	contextToDraw.drawImage(
		drawable,
		fitted.left,
		fitted.top,
		fitted.width,
		fitted.height,
	);
};

// Whole-pixel translations preserve the layout pixel grid used for snapping.
const preservesPixelGrid = ({a, b, c, d, e, f}: DOMMatrix) =>
	a === 1 &&
	b === 0 &&
	c === 0 &&
	d === 1 &&
	Number.isInteger(e) &&
	Number.isInteger(f);

// A visible pixel may depend on source pixels outside the output frame.
// Crop in device coordinates first so the filter can extend past the image.
const drawVisibleCrop = (
	ctx: OffscreenCanvasRenderingContext2D,
	clip: Path2D,
	draw: (target: OffscreenCanvasRenderingContext2D) => void,
) => {
	if (
		!ctx.filter ||
		ctx.filter === 'none' ||
		!ctx.canvas.width ||
		!ctx.canvas.height
	)
		return false;
	const bounds = parseFilterOutsets(ctx.filter);
	if (!bounds.left && !bounds.right && !bounds.top && !bounds.bottom) {
		return false;
	}

	// A shadow cast to the right pulls in source pixels from the left.
	const left = Math.ceil(bounds.right);
	const top = Math.ceil(bounds.bottom);
	const padX = left + Math.ceil(bounds.left);
	const padY = top + Math.ceil(bounds.top);
	let {width, height} = ctx.canvas;
	// Split only oversized frames. Avoid repeatedly painting huge filter
	// margins for a tiny tile when the filter itself exhausts the budget.
	while (!fitsCropBudget(width + padX, height + padY)) {
		if (width >= height && width > 256) {
			width = Math.ceil(width / 2);
		} else if (height > 256) {
			height = Math.ceil(height / 2);
		} else {
			return false;
		}
	}

	const surface = new OffscreenCanvas(width + padX, height + padY);
	try {
		const target = surface.getContext('2d');
		if (!target) return false;

		const matrix = ctx.getTransform();
		for (let y = 0; y < ctx.canvas.height; y += height) {
			for (let x = 0; x < ctx.canvas.width; x += width) {
				target.clearRect(0, 0, surface.width, surface.height);
				target.save();
				target.setTransform(
					matrix.a,
					matrix.b,
					matrix.c,
					matrix.d,
					matrix.e + left - x,
					matrix.f + top - y,
				);
				target.clip(clip);
				draw(target);
				target.restore();

				// Sample overlapping source regions but composite each pixel once.
				ctx.save();
				try {
					ctx.resetTransform();
					const tile = new Path2D();
					tile.rect(x, y, width, height);
					ctx.clip(tile);
					ctx.drawImage(surface, x - left, y - top);
				} finally {
					ctx.restore();
				}
			}
		}

		return true;
	} finally {
		surface.width = 0;
	}
};

export const canSnapCover = ({
	image,
	style,
	box,
	matrix,
	context,
}: {
	image: HTMLImageElement;
	style: CSSStyleDeclaration;
	box: DOMRect;
	matrix: DOMMatrix;
	context: OffscreenCanvasRenderingContext2D;
}) =>
	(style.objectFit === 'cover' || style.objectFit === 'fill') &&
	matrix.is2D &&
	(matrix.a !== 1 || matrix.b !== 0 || matrix.c !== 0 || matrix.d !== 1) &&
	matrix.a === matrix.d &&
	matrix.b === -matrix.c &&
	Math.hypot(matrix.a, matrix.b) > 0 &&
	style.padding === '0px' &&
	style.borderWidth === '0px' &&
	(image.currentCSSZoom ?? 1) === 1 &&
	// The fitted bitmap and crop are snapped after resolving object-position.
	// Keep subpixel slivers out of this path because they can round to zero.
	box.width >= 1 &&
	box.height >= 1 &&
	// At natural size the default fill uses the same bitmap bounds as cover.
	((style.objectFit === 'cover' &&
		box.width < image.naturalWidth &&
		box.height < image.naturalHeight) ||
		(box.width === image.naturalWidth && box.height === image.naturalHeight)) &&
	!image.srcset &&
	!(image.parentElement instanceof HTMLPictureElement) &&
	style.imageRendering === 'auto' &&
	context.imageSmoothingEnabled &&
	context.imageSmoothingQuality === 'low' &&
	/Chrome\/|Chromium\//.test(
		image.ownerDocument.defaultView?.navigator.userAgent ?? '',
	) &&
	!isSvgImage(image) &&
	!hasTranslatedBounds(image, {
		allowIdentityTransform: true,
		checkScroll: true,
	});

/**
 * Draw an image or canvas element using the object-fit CSS property.
 */
const drawReplacedElement = async ({
	projectedOrigin,
	willBeProjected,
	snapFit,
	fittedLayout,
	zoomHost,
	imageCropBuffer,
	layerTranslation,
	drawable,
	dimensions: borderBox,
	snapLayoutBox,
	computedStyle,
	contextToDraw,
}: {
	projectedOrigin: InternalState['projectedOrigin'];
	willBeProjected: boolean;
	snapFit: boolean;
	fittedLayout: DOMRect | null;
	zoomHost: Element | null;
	imageCropBuffer: InternalState['imageCropBuffer'];
	layerTranslation: InternalState['layoutTranslation'] | null;
	drawable: HTMLImageElement | HTMLCanvasElement;
	snapLayoutBox: Parameters<DrawFn>[0]['snapLayoutBox'];
	dimensions: DOMRect;
	computedStyle: CSSStyleDeclaration;
	contextToDraw: OffscreenCanvasRenderingContext2D;
}) => {
	// object-fit and object-position both use the content box. Leave the
	// padding and border to the surrounding box paint.
	const inset =
		computedStyle.padding !== '0px' || computedStyle.borderWidth !== '0px';
	const zoom = drawable.currentCSSZoom ?? 1;
	const content = inset
		? getContentBox(borderBox, computedStyle, zoom)
		: drawable instanceof HTMLImageElement && fittedLayout
			? fittedLayout
			: borderBox;
	const userAgent =
		drawable.ownerDocument.defaultView?.navigator.userAgent ?? '';
	const isChromium = /Chrome\/|Chromium\//.test(userAgent);
	const objectFit = parseObjectFit(computedStyle.objectFit);

	const intrinsicSize = getIntrinsicSize(drawable);

	const fitted =
		objectFit === 'contain' ||
		objectFit === 'cover' ||
		objectFit === 'scale-down';
	// Firefox also aligns fitted canvas edges before cropping at 1:1.
	// Keep fractional-scale sampling and transformed bounds unchanged.
	const snapFirefoxCanvas =
		drawable instanceof HTMLCanvasElement &&
		fitted &&
		/Firefox\//.test(userAgent) &&
		preservesPixelGrid(contextToDraw.getTransform()) &&
		!hasTranslatedBounds(drawable, null);
	// Resolve length offsets against the unsnapped fill box, then align
	// the bitmap and its clip together in layout space.
	const fillCanvas =
		drawable instanceof HTMLCanvasElement && objectFit === 'fill';
	const defaultFill = fillCanvas && computedStyle.objectPosition === '50% 50%';
	const needsSnapOrigin =
		fitted || (fillCanvas && !defaultFill && Boolean(snapLayoutBox));
	// A fade or clip can move the zoom into the intermediate surface.
	// For contain, align the letterbox edges before that zoom when the
	// canvas starts on the layer grid. The fitted size can be fractional.
	const layerBox =
		isChromium &&
		drawable instanceof HTMLCanvasElement &&
		objectFit === 'contain' &&
		layerTranslation &&
		!layerTranslation.x &&
		!layerTranslation.y &&
		!zoomHost &&
		!inset
			? drawable.getBoundingClientRect()
			: null;
	const alignedLayer =
		layerBox && Number.isInteger(layerBox.x) && Number.isInteger(layerBox.y);
	// The walker moves transforms on the canvas or its ancestors into
	// the drawing context. Allow the remaining identity matrices when
	// the measured bounds still use the layout pixel grid.
	const chromiumCanvas =
		drawable instanceof HTMLCanvasElement &&
		isChromium &&
		(needsSnapOrigin || !Number.isInteger(contextToDraw.getTransform().a)) &&
		!hasTranslatedBounds(
			drawable,
			fitted &&
				(contextToDraw.getTransform().isIdentity ||
					(!layerTranslation && !zoomHost) ||
					alignedLayer)
				? {allowIdentityTransform: true, checkScroll: true}
				: null,
		);
	// Align default canvas fills in layout space before painting.
	// Keep the fitted canvas path below responsible for its own snapping.
	const dimensions =
		snapLayoutBox &&
		(defaultFill || (isChromium && inset)) &&
		!(chromiumCanvas && needsSnapOrigin)
			? snapLayoutBox(content)
			: content;
	// Firefox rounds the translation separately from the canvas layout box.
	if (defaultFill && dimensions !== content && /Firefox\//.test(userAgent)) {
		const {e, f} = contextToDraw.getTransform();
		dimensions.x = Math.round(dimensions.x + e) - e;
		dimensions.y = Math.round(dimensions.y + f) - f;
	}

	if (dimensions.width <= 0 || dimensions.height <= 0) return;
	const svgImage = isSvgImage(drawable);
	const previousQuality = contextToDraw.imageSmoothingQuality;
	const chromiumImage =
		drawable instanceof HTMLImageElement &&
		!svgImage &&
		computedStyle.imageRendering === 'auto' &&
		contextToDraw.imageSmoothingEnabled &&
		previousQuality === 'low' &&
		isChromium;
	// A precomposed opacity layer can carry the zoom in its raster scale
	// instead of the image transform. Snap the fitted edges in layout space,
	// keeping the fractional offset of the layer's cutout.
	const layerCover =
		!snapFit &&
		layerTranslation !== null &&
		chromiumImage &&
		objectFit === 'cover' &&
		canSnapCover({
			image: drawable,
			style: computedStyle,
			box: dimensions,
			matrix: contextToDraw.getTransform(),
			context: contextToDraw,
		});
	const snapImage =
		snapFit ||
		layerCover ||
		(chromiumImage &&
			((dimensions.width < intrinsicSize.width &&
				dimensions.height < intrinsicSize.height) ||
				(dimensions.width === intrinsicSize.width &&
					dimensions.height === intrinsicSize.height)) &&
			// An export scale changes the destination, not the layout used for fitting.
			(preservesPixelGrid(contextToDraw.getTransform()) ||
				(snapLayoutBox !== null && objectFit === 'cover')) &&
			!hasTranslatedBounds(drawable, {
				allowIdentityTransform: true,
				checkScroll: true,
			}));
	// Resolve the aspect ratio and percentage position before snapping the
	// fitted edges. A rounded layout width can move a cover crop by a pixel.
	const fitSize = fittedLayout ?? dimensions;
	// A parent zoom moves the fitted edges off the layout grid even when
	// the canvas has whole CSS dimensions. Sample the edge pixel centers
	// instead of blending the outer rows with the background a second time.
	const projectedFit =
		drawable instanceof HTMLCanvasElement &&
		fittedLayout !== null &&
		(zoomHost ||
			fitSize.width !== dimensions.width ||
			fitSize.height !== dimensions.height);
	// The DOM still reports viewport coordinates after the plane has been
	// aligned. Snap the fitted edges relative to the texture being painted.
	let snapOrigin: Pick<DOMRect, 'left' | 'top'> | null = null;
	if (snapFit) snapOrigin = dimensions;
	else if (
		(chromiumCanvas && needsSnapOrigin) ||
		snapFirefoxCanvas ||
		snapImage
	) {
		const box = layerBox ?? drawable.getBoundingClientRect();
		if (projectedOrigin) {
			const grid = projectedGridOffset(projectedOrigin, null);
			snapOrigin = {left: box.left - grid.x, top: box.top - grid.y};
		} else snapOrigin = box;
	}

	const visibleOverflow = getVisibleOverflow(computedStyle, userAgent);
	const result = calculateObjectFit({
		visibleOverflow,
		quantizePosition: snapImage,
		objectFit,
		objectPosition: computedStyle.objectPosition,
		// The layer matrix already accounts for the fractional offset of
		// the scaled ancestor. Only snap the image within that layer.
		snapOrigin:
			layerCover && !projectedOrigin && snapOrigin
				? {
						left: snapOrigin.left - layerTranslation.x,
						top: snapOrigin.top - layerTranslation.y,
					}
				: snapOrigin,
		containerSize: {
			width: fitSize.width,
			height: fitSize.height,
			left: dimensions.left,
			top: dimensions.top,
		},
		zoom,
		contentOffset: inset
			? {
					left: dimensions.left - borderBox.left,
					top: dimensions.top - borderBox.top,
				}
			: null,
		intrinsicSize,
	});

	if (result.destWidth === 0 || result.destHeight === 0) {
		return;
	}

	if (
		zoomHost &&
		isChromium &&
		fitted &&
		drawable instanceof HTMLCanvasElement &&
		computedStyle.imageRendering === 'auto' &&
		drawPaintedZoom({
			ctx: contextToDraw,
			canvas: drawable,
			fit: result,
			buffers: imageCropBuffer,
			style: getComputedStyle(zoomHost),
		})
	)
		return;

	// Responsive sources have density-corrected natural sizes. Like SVGs,
	// crop the destination to avoid indexing decoded pixels with CSS units.
	const responsiveCrop =
		chromiumImage &&
		(drawable.srcset || drawable.parentElement instanceof HTMLPictureElement) &&
		(result.sourceWidth !== intrinsicSize.width ||
			result.sourceHeight !== intrinsicSize.height);
	if (svgImage || responsiveCrop) {
		const scaleX = result.destWidth / result.sourceWidth;
		const scaleY = result.destHeight / result.sourceHeight;
		const destX = result.destX - result.sourceX * scaleX;
		const destY = result.destY - result.sourceY * scaleY;
		// Reconstruct only cropped axes. Dividing and multiplying a fitted
		// extent can add a fraction of a pixel and trigger a full crop buffer.
		const destWidth =
			result.sourceWidth === intrinsicSize.width
				? result.destWidth
				: intrinsicSize.width * scaleX;
		const destHeight =
			result.sourceHeight === intrinsicSize.height
				? result.destHeight
				: intrinsicSize.height * scaleY;

		// Keep clipping, filter allocation and compositing on the same pixel
		// grid as the fitted bitmap, even when the layout box is fractional.
		// The fitted destination already includes visible overflow and clips
		// the other axis. Clipping it to the content box again loses SVG pixels.
		const box =
			snapImage || visibleOverflow
				? new DOMRect(
						result.destX,
						result.destY,
						result.destWidth,
						result.destHeight,
					)
				: dimensions;
		const overflowsBox =
			destX < box.left ||
			destY < box.top ||
			destX + destWidth > box.left + box.width ||
			destY + destHeight > box.top + box.height;

		if (!overflowsBox) {
			contextToDraw.drawImage(drawable, destX, destY, destWidth, destHeight);
			return;
		}

		// Crop on a separate canvas instead of clipping this context, so that a
		// CSS filter set on this context (e.g. blur) can still extend past the box.
		const {a, b, c, d} = contextToDraw.getTransform();
		const cropWidth = Math.max(1, Math.ceil(box.width * Math.hypot(a, b)));
		const cropHeight = Math.max(1, Math.ceil(box.height * Math.hypot(c, d)));
		// The transformed box can be much larger than the visible frame.
		// Limit filter work to the frame and its contributing pixels.
		// Clip directly if no overflow is needed or even that exceeds budget.
		if (
			!fitsCropBudget(cropWidth, cropHeight) ||
			(responsiveCrop && contextToDraw.filter === 'none')
		) {
			const clip = new Path2D();
			clip.rect(box.left, box.top, box.width, box.height);
			const draw = (target: OffscreenCanvasRenderingContext2D) =>
				target.drawImage(drawable, destX, destY, destWidth, destHeight);
			if (drawVisibleCrop(contextToDraw, clip, draw)) return;

			contextToDraw.save();
			try {
				contextToDraw.clip(clip);
				draw(contextToDraw);
			} finally {
				contextToDraw.restore();
			}

			return;
		}

		const crop = new OffscreenCanvas(cropWidth, cropHeight);
		const cropContext = crop.getContext('2d');
		if (!cropContext) {
			throw new Error('Could not get 2D context to crop image');
		}

		cropContext.scale(cropWidth / box.width, cropHeight / box.height);
		cropContext.drawImage(
			drawable,
			destX - box.left,
			destY - box.top,
			destWidth,
			destHeight,
		);
		contextToDraw.drawImage(crop, box.left, box.top, box.width, box.height);
		return;
	}

	const previousSmoothing = contextToDraw.imageSmoothingEnabled;
	using _restoreImageSmoothing = {
		[Symbol.dispose]: () => {
			contextToDraw.imageSmoothingEnabled = previousSmoothing;
			contextToDraw.imageSmoothingQuality = previousQuality;
		},
	};
	if (computedStyle.imageRendering === 'pixelated') {
		contextToDraw.imageSmoothingEnabled = false;
	}

	// Preserve the concrete destination size when the entire image is visible.
	if (
		drawable instanceof HTMLImageElement &&
		result.sourceX === 0 &&
		result.sourceY === 0 &&
		result.sourceWidth === intrinsicSize.width &&
		result.sourceHeight === intrinsicSize.height
	) {
		// The output scale and CSS transforms can shrink a bitmap even when
		// the layout box matches its intrinsic size.
		if (chromiumImage) {
			const {a, b, c, d} = contextToDraw.getTransform();
			if (
				result.destWidth * Math.hypot(a, b) < intrinsicSize.width ||
				result.destHeight * Math.hypot(c, d) < intrinsicSize.height
			) {
				contextToDraw.imageSmoothingQuality = 'medium';
			}
		}

		contextToDraw.drawImage(
			drawable,
			result.destX,
			result.destY,
			result.destWidth,
			result.destHeight,
		);
		return;
	}

	if (
		isChromium &&
		drawable instanceof HTMLCanvasElement &&
		((defaultFill &&
			Number.isInteger(borderBox.x) &&
			Number.isInteger(borderBox.y)) ||
			((objectFit === 'cover' || objectFit === 'contain') &&
				computedStyle.borderRadius === '0px')) &&
		Number.isInteger(borderBox.width) &&
		Number.isInteger(borderBox.height) &&
		drawRoundedCanvas({
			ctx: contextToDraw,
			canvas: drawable,
			fit: result,
			style: computedStyle,
			buffers: imageCropBuffer,
		})
	)
		return;
	if (
		(chromiumCanvas || projectedFit) &&
		// A painted parent in software Chromium clips the crop at pixel centers.
		// Leave transparent parents on the existing bitmap sampling path.
		!(
			projectedFit &&
			zoomHost &&
			hasHardImageEdges() &&
			!isColorTransparent(getComputedStyle(zoomHost).backgroundColor)
		) &&
		drawFittedBitmap({
			ctx: contextToDraw,
			bitmap: drawable,
			fit: result,
			crop: null,
		})
	) {
		return;
	}

	if (
		chromiumImage &&
		(objectFit === 'cover' || objectFit === 'none') &&
		(await drawCroppedImage({
			willBeProjected,
			ctx: contextToDraw,
			image: drawable,
			fit: result,
			buffers: imageCropBuffer,
			// Software Chromium samples the scaled layer directly. Copying
			// the source first changes the colors along interior edges.
			snapped: snapImage && !(layerCover && hasHardImageEdges()),
		}))
	)
		return;

	if (
		drawable instanceof HTMLCanvasElement &&
		drawRotatedCanvas(contextToDraw, drawable, result, computedStyle)
	)
		return;

	// Use the 9-argument drawImage to support source cropping (for cover mode)
	contextToDraw.drawImage(
		drawable,
		result.sourceX,
		result.sourceY,
		result.sourceWidth,
		result.sourceHeight,
		result.destX,
		result.destY,
		result.destWidth,
		result.destHeight,
	);
};

export const drawDomElement = (
	node: HTMLElement | SVGElement,
	{
		visibility,
		imageCropBuffer,
		layoutRoot,
		layoutTranslation,
		willBeProjected,
		projectedOrigin,
	}: InternalState,
	alignment: {fittedLayout: DOMRect | null; zoomHost: Element | null} | null,
) => {
	const domDrawFn: DrawFn = async ({
		snapLayoutBox,
		dimensions,
		contextToDraw,
		computedStyle,
	}) => {
		// Handle SVG elements separately - they use "contain" behavior by default
		if (node instanceof SVGSVGElement) {
			const drawable = await turnSvgIntoDrawable(node, null, visibility);
			const userAgent =
				node.ownerDocument.defaultView?.navigator.userAgent ?? '';
			drawSvg({
				drawable,
				dimensions,
				contextToDraw,
				readback:
					/AppleWebKit/.test(userAgent) &&
					!/Chrome\/|Chromium\/|Android/.test(userAgent) &&
					Boolean(node.querySelector('text, foreignObject')) &&
					!node.querySelector('feImage'),
			});
			return;
		}

		// Handle replaced elements (img, canvas) with object-fit support
		if (node instanceof HTMLImageElement || node instanceof HTMLCanvasElement) {
			try {
				await drawReplacedElement({
					projectedOrigin,
					willBeProjected,
					snapFit: alignment !== null,
					fittedLayout: alignment?.fittedLayout ?? null,
					zoomHost: alignment?.zoomHost ?? null,
					imageCropBuffer,
					layerTranslation: layoutRoot ? layoutTranslation : null,
					snapLayoutBox,
					drawable: node,
					dimensions,
					computedStyle,
					contextToDraw,
				});
			} catch (err) {
				if (node instanceof HTMLImageElement) {
					const readableError = getReadableImageError(err, node);
					if (readableError) {
						throw readableError;
					}
				}

				throw err;
			}
		}
	};

	return domDrawFn;
};
