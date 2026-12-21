import type {InternalState} from '../internal-state';
import {splitAtTopLevel} from './background-image-rect';
import {parseBorderRadius, setBorderRadius} from './border-radius';
import type {ObjectFitResult} from './calculate-object-fit';
import {calculateObjectFit, parseObjectFit} from './calculate-object-fit';
import {drawBorder} from './draw-border';
import {drawCroppedImage, fitsCropBudget} from './draw-cropped-image';
import {drawOutline} from './draw-outline';
import {drawRotatedCanvas} from './draw-rotated-canvas';
import type {DrawFn} from './drawn-fn';
import {parseFilterOutsets} from './filter-outsets';
import {fitSvgIntoItsContainer} from './fit-svg-into-its-dimensions';
import {getContentBox} from './get-padding-box';
import {fitsGradientSurface} from './gradient-surface';
import {scaleFilterLengths} from './handle-filter';
import {hasTranslatedBounds} from './has-translated-bounds';
import {parseUrlFunction} from './mask-image';
import {getEmbeddedRasterImage} from './raster-image-loader';
import {
	filterMargin,
	inlineGradientFilter,
	svgBoxFallbacks,
	svgBackgroundBands,
	svgFilterMargins,
	turnSvgWithBackgroundIntoDrawable,
	needsInlineBackground,
} from './turn-svg-into-drawable';
import {fallbackShadows} from './wrap-shadowed-svg';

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

// A filter group has its own cutout, but WebKit still samples conic
// gradients relative to the lower-left corner of the enclosing surface.
export const gradientOrigins = new WeakMap<
	OffscreenCanvas,
	{left: number; bottom: number}
>();

export const drawImageThroughReadbackCanvas = ({
	preserveOrigin,
	drawable,
	fitted,
	context,
}: {
	preserveOrigin: boolean;
	drawable: HTMLImageElement | OffscreenCanvas;
	fitted: ReturnType<typeof fitSvgIntoItsContainer>;
	context: OffscreenCanvasRenderingContext2D;
}) => {
	const {width, height} = context.canvas;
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

	const copyWidth = right - left;
	const copyHeight = bottom - top;
	// WebKit samples conic edges relative to the lower-left canvas origin.
	// Keep those coordinates while copying only the affected pixels.
	const fits = (w: number, h: number) =>
		w <= 16384 && h <= 16384 && w * h <= 16 * 1024 ** 2;
	const offset = preserveOrigin ? gradientOrigins.get(context.canvas) : null;
	const parentX = -(offset?.left ?? 0);
	const base = height + (offset?.bottom ?? 0);
	const expand = preserveOrigin && fits(right - parentX, base - top);
	const originX = expand ? parentX : left;
	const scratchWidth = right - originX;
	const scratchHeight = (expand ? base : bottom) - top;
	if (
		context.globalCompositeOperation !== 'source-over' ||
		width <= 0 ||
		height <= 0 ||
		!fits(scratchWidth, scratchHeight)
	) {
		return false;
	}

	if (copyWidth <= 0 || copyHeight <= 0) return true;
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
			copyWidth,
			copyHeight,
			left - originX,
			0,
			copyWidth,
			copyHeight,
		);
		readbackContext.setTransform(
			transform.a,
			transform.b,
			transform.c,
			transform.d,
			transform.e - originX,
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
			copyBounds.rect(left, top, copyWidth, copyHeight);
			context.clip(copyBounds);
			context.globalCompositeOperation = 'copy';
			context.globalAlpha = 1;
			context.filter = 'none';
			context.shadowColor = 'transparent';
			context.drawImage(
				scratch,
				left - originX,
				0,
				copyWidth,
				copyHeight,
				left,
				top,
				copyWidth,
				copyHeight,
			);
		} finally {
			context.restore();
		}

		return true;
	} finally {
		scratch.width = 0;
		scratch.height = 0;
	}
};

const createSvgFilterLayer = (
	target: OffscreenCanvasRenderingContext2D,
	box: DOMRect,
	margin: ReturnType<typeof filterMargin>,
	zoom: number,
) => {
	const rect = margin
		? new DOMRect(
				box.x - margin.left * zoom,
				box.y - margin.top * zoom,
				box.width + (margin.left + margin.right) * zoom,
				box.height + (margin.top + margin.bottom) * zoom,
			)
		: box;
	const {a, b, c, d} = target.getTransform();
	const scale = Math.max(Math.hypot(a, b), Math.hypot(c, d));
	if (
		!(scale > 0 && rect.width > 0 && rect.height > 0) ||
		!Number.isFinite(scale * Math.max(rect.width, rect.height))
	)
		return null;
	let density = scale;
	while (
		!fitsGradientSurface(
			Math.max(1, Math.ceil(rect.width * density)),
			Math.max(1, Math.ceil(rect.height * density)),
		)
	)
		density /= 2;
	const context = new OffscreenCanvas(
		Math.max(1, Math.ceil(rect.width * density)),
		Math.max(1, Math.ceil(rect.height * density)),
	).getContext('2d');
	if (!context) return null;
	context.scale(density, density);
	context.translate(-rect.x, -rect.y);
	return {context, rect, density};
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
			preserveOrigin: false,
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

// Chrome clips the fitted image to the enclosing device pixels of the
// content box. The bitmap itself covers pixel centers in [start, end).
const getCanvasSpans = ({
	start,
	length,
	origin,
	size,
	sourceSize,
}: {
	start: number;
	length: number;
	origin: number;
	size: number;
	sourceSize: number;
}) => {
	const end = start + length;
	const from = origin < start ? Math.floor(start) : Math.ceil(start - 0.5);
	const to = origin + size > end ? Math.ceil(end) : Math.ceil(end - 0.5);
	const first = Math.min(to, Math.max(from, Math.ceil(origin)));
	const last = Math.max(first, Math.min(to, Math.floor(origin + size)));

	// drawImage antialiases partial pixels against the background. Sample
	// these edge pixels separately at their centers, clamped to the source.
	const edge = (pixel: number) => ({
		clip: pixel,
		length: 1,
		source: Math.max(
			0,
			Math.min(
				sourceSize - 1,
				((pixel + 0.5 - origin) * sourceSize) / size - 0.5,
			),
		),
		sourceSize: 1,
		origin: pixel,
		size: 1,
	});
	const spans = [];
	if (from < first) spans.push(edge(from));
	if (first < last)
		spans.push({
			clip: first,
			length: last - first,
			source: 0,
			sourceSize,
			origin,
			size,
		});
	if (last < to) spans.push(edge(last));
	return spans;
};

const drawCanvasAtFractionalEdges = (
	ctx: OffscreenCanvasRenderingContext2D,
	canvas: HTMLCanvasElement,
	fit: ObjectFitResult,
) => {
	const m = ctx.getTransform();
	if (
		m.a !== m.d ||
		m.a <= 0 ||
		Number.isInteger(m.a) ||
		!Number.isInteger(m.a * 4) ||
		m.b !== 0 ||
		m.c !== 0 ||
		!ctx.imageSmoothingEnabled ||
		ctx.filter !== 'none' ||
		ctx.globalCompositeOperation !== 'source-over' ||
		ctx.shadowColor !== 'rgba(0, 0, 0, 0)'
	) {
		return false;
	}

	// Match the canvas float32 coordinates after applying the layer offset.
	const x = Math.fround(m.a * fit.destX + m.e);
	const y = Math.fround(m.d * fit.destY + m.f);
	const width = m.a * fit.destWidth;
	const height = m.d * fit.destHeight;
	const edges = [x, y, x + width, y + height];
	if (
		edges.every(Number.isInteger) ||
		!edges.every((edge) => Number.isInteger(edge * 4))
	) {
		return false;
	}

	const originX = Math.fround(m.a * fit.bitmap.x + m.e);
	const originY = Math.fround(m.d * fit.bitmap.y + m.f);
	const fullWidth = fit.bitmap.width * m.a;
	const fullHeight = fit.bitmap.height * m.d;

	const columns = getCanvasSpans({
		start: x,
		length: width,
		origin: originX,
		size: fullWidth,
		sourceSize: canvas.width,
	});
	const rows = getCanvasSpans({
		start: y,
		length: height,
		origin: originY,
		size: fullHeight,
		sourceSize: canvas.height,
	});
	for (const column of columns) {
		for (const row of rows) {
			const clip = new Path2D();
			clip.rect(column.clip, row.clip, column.length, row.length);
			ctx.save();
			try {
				ctx.resetTransform();
				ctx.clip(clip);
				ctx.drawImage(
					canvas,
					column.source,
					row.source,
					column.sourceSize,
					row.sourceSize,
					column.origin,
					row.origin,
					column.size,
					row.size,
				);
			} finally {
				ctx.restore();
			}
		}
	}

	return true;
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

const isSvgImage = (drawable: HTMLImageElement | HTMLCanvasElement) =>
	drawable instanceof HTMLImageElement &&
	(/^data:image\/svg\+xml[\t\n\f\r ]*[;,]/i.test(drawable.currentSrc) ||
		(drawable.currentSrc !== '' &&
			new URL(drawable.currentSrc).pathname.toLowerCase().endsWith('.svg')));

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
	style.objectFit === 'cover' &&
	matrix.is2D &&
	(matrix.a !== 1 || matrix.b !== 0 || matrix.c !== 0 || matrix.d !== 1) &&
	matrix.a === matrix.d &&
	matrix.b === -matrix.c &&
	Math.hypot(matrix.a, matrix.b) > 0 &&
	style.padding === '0px' &&
	style.borderWidth === '0px' &&
	(image.currentCSSZoom ?? 1) === 1 &&
	Number.isInteger(box.width) &&
	Number.isInteger(box.height) &&
	box.width < image.naturalWidth &&
	box.height < image.naturalHeight &&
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
	snappedCover,
	imageCropBuffer,
	drawable,
	dimensions: borderBox,
	snapLayoutBox,
	computedStyle,
	contextToDraw,
}: {
	snappedCover: boolean;
	imageCropBuffer: InternalState['imageCropBuffer'];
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
		: borderBox;
	const userAgent =
		drawable.ownerDocument.defaultView?.navigator.userAgent ?? '';
	const isChromium = /Chrome\/|Chromium\//.test(userAgent);
	const objectFit = parseObjectFit(computedStyle.objectFit);

	const intrinsicSize =
		drawable instanceof HTMLImageElement
			? {width: drawable.naturalWidth, height: drawable.naturalHeight}
			: {width: drawable.width, height: drawable.height};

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
	const chromiumCanvas =
		drawable instanceof HTMLCanvasElement &&
		isChromium &&
		(needsSnapOrigin || !Number.isInteger(contextToDraw.getTransform().a)) &&
		!hasTranslatedBounds(drawable, null);
	// Chromium aligns the content edges in layout space before painting.
	// Keep the fitted canvas path below responsible for its own snapping.
	const dimensions =
		(inset || defaultFill) &&
		isChromium &&
		snapLayoutBox &&
		!(chromiumCanvas && needsSnapOrigin)
			? snapLayoutBox(content)
			: content;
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
	const snapImage =
		snappedCover ||
		(chromiumImage &&
			dimensions.width < intrinsicSize.width &&
			dimensions.height < intrinsicSize.height &&
			preservesPixelGrid(contextToDraw.getTransform()) &&
			!hasTranslatedBounds(drawable, {
				allowIdentityTransform: true,
				checkScroll: true,
			}));
	const result = calculateObjectFit({
		quantizePosition: snapImage,
		objectFit,
		objectPosition: computedStyle.objectPosition,
		snapOrigin: snappedCover
			? dimensions
			: (chromiumCanvas && needsSnapOrigin) || snapFirefoxCanvas || snapImage
				? drawable.getBoundingClientRect()
				: null,
		containerSize: {
			width: dimensions.width,
			height: dimensions.height,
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
		const destWidth = intrinsicSize.width * scaleX;
		const destHeight = intrinsicSize.height * scaleY;

		// Keep clipping, filter allocation and compositing on the same pixel
		// grid as the fitted bitmap, even when the layout box is fractional.
		const box = snapImage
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
		chromiumCanvas &&
		drawCanvasAtFractionalEdges(contextToDraw, drawable, result)
	) {
		return;
	}

	if (
		chromiumImage &&
		(objectFit === 'cover' || objectFit === 'none') &&
		(await drawCroppedImage({
			ctx: contextToDraw,
			image: drawable,
			fit: result,
			buffers: imageCropBuffer,
			snapped: snapImage,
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
	{visibility, imageCropBuffer, rasterImageLoaderState}: InternalState,
	snappedCover: boolean,
) => {
	const domDrawFn: DrawFn = async ({
		snapLayoutBox,
		dimensions,
		contextToDraw,
		computedStyle,
	}) => {
		// Handle SVG elements separately - they use "contain" behavior by default
		if (node instanceof SVGSVGElement) {
			// SVG image documents cannot load the page's raster URLs. Resolve them
			// through the same loader as canvas backgrounds before serializing the group.
			const image = computedStyle.backgroundImage;
			let embedded: {
				image: string;
				rasterSizes: Map<number, {width: number; height: number}>;
			} | null = null;
			if (
				image.includes('url(') &&
				image.includes('gradient(') &&
				(visibility.get(node) ?? computedStyle.visibility) === 'visible' &&
				!visibility.paintedSvgBackgrounds.has(node) &&
				needsInlineBackground(node)
			) {
				const rasterSizes = new Map<number, {width: number; height: number}>();
				const layers = splitAtTopLevel(image, ',');
				for (const [i, layer] of layers.entries()) {
					const src = parseUrlFunction(layer);
					if (src === null || /^data:image\/svg\+xml/i.test(src)) continue;
					const raster = await getEmbeddedRasterImage({
						src,
						state: rasterImageLoaderState,
						sourceProperty: 'background-image',
					});
					const {width, height} = raster.image;
					rasterSizes.set(i, {width, height});
					layers[i] = 'url("' + raster.src + '")';
				}

				embedded = {image: layers.join(', '), rasterSizes};
			}

			const drawable = await turnSvgWithBackgroundIntoDrawable(
				node,
				null,
				visibility,
				embedded,
			);
			const userAgent =
				node.ownerDocument.defaultView?.navigator.userAgent ?? '';
			const margin = svgFilterMargins.get(drawable);
			const zoom = node.currentCSSZoom ?? 1;
			// WebKit samples repeated tiles across a border using accelerated paint.
			// Readback changes the color and position of conic gradient stops.
			const tiledBorder =
				computedStyle.borderWidth !== '0px' &&
				computedStyle.backgroundRepeat !== 'no-repeat' &&
				computedStyle.backgroundOrigin !== 'border-box' &&
				(inlineGradientFilter(node, computedStyle) !== null ||
					(computedStyle.backgroundImage.includes('gradient(') &&
						needsInlineBackground(node)));
			const shadow = fallbackShadows.get(drawable);
			if (shadow) {
				const cssZoom = node.currentCSSZoom ?? 1;
				const x = dimensions.left - shadow.left * cssZoom;
				const y = dimensions.top - shadow.top * cssZoom;
				const width = shadow.width * cssZoom;
				const height = shadow.height * cssZoom;
				const clip = new Path2D();
				clip.rect(x, y, width, height);
				clip.rect(
					dimensions.x,
					dimensions.y,
					dimensions.width,
					dimensions.height,
				);
				contextToDraw.save();
				try {
					contextToDraw.clip(clip, 'evenodd');
					contextToDraw.drawImage(shadow.image, x, y, width, height);
				} finally {
					contextToDraw.restore();
				}
			}

			const fallbackRadius = svgBoxFallbacks.has(drawable)
				? parseBorderRadius({
						borderRadius: computedStyle.borderRadius,
						width: dimensions.width,
						height: dimensions.height,
					})
				: null;
			// A blob retry loses the foreignObject that grouped the background,
			// SVG and border. Filter them together to avoid double alpha at edges.
			const filter =
				fallbackRadius &&
				'filter' in OffscreenCanvasRenderingContext2D.prototype &&
				inlineGradientFilter(node, computedStyle);
			const filterLayer = filter
				? createSvgFilterLayer(
						contextToDraw,
						dimensions,
						filterMargin(filter, computedStyle),
						zoom,
					)
				: null;
			const target = filterLayer?.context ?? contextToDraw;
			// The blob image has no CSS box model. Its nested SVG occupies
			// the content box, so both inner clips include all of its content.
			const bands = fallbackRadius ? svgBackgroundBands.get(drawable) : null;
			for (let index = 0; index < (bands?.length ?? 1); index++) {
				const backgroundClip =
					bands?.[index].clip ?? computedStyle.backgroundClip;
				const innerClip =
					backgroundClip === 'content-box' || backgroundClip === 'padding-box';
				const finishFallback =
					fallbackRadius &&
					setBorderRadius({
						zoom,
						ctx: target,
						rect: dimensions,
						borderRadius: fallbackRadius,
						forceClipEvenWhenZero:
							Boolean(bands) || innerClip || Boolean(margin),
						computedStyle,
						backgroundClip: innerClip ? backgroundClip : 'border-box',
					});
				try {
					if (index > 0 && bands && fallbackRadius) {
						// restore() restores the clip, but retains the current path.
						setBorderRadius({
							zoom,
							ctx: target,
							rect: dimensions,
							borderRadius: fallbackRadius,
							forceClipEvenWhenZero: true,
							computedStyle,
							backgroundClip: bands[index - 1].clip,
						})();
						target.rect(
							dimensions.x,
							dimensions.y,
							dimensions.width,
							dimensions.height,
						);
						target.clip('evenodd');
					}

					drawSvg({
						drawable: bands?.[index].image ?? drawable,
						dimensions: margin
							? new DOMRect(
									dimensions.left - margin.left * zoom,
									dimensions.top - margin.top * zoom,
									dimensions.width + (margin.left + margin.right) * zoom,
									dimensions.height + (margin.top + margin.bottom) * zoom,
								)
							: dimensions,
						contextToDraw: target,
						readback:
							/AppleWebKit/.test(userAgent) &&
							!/Chrome\/|Chromium\/|Android/.test(userAgent) &&
							(Boolean(node.querySelector('text, foreignObject')) ||
								(!visibility.paintedSvgBackgrounds.has(node) &&
									computedStyle.backgroundImage.includes('gradient('))) &&
							!tiledBorder &&
							!node.querySelector('feImage'),
					});
				} finally {
					finishFallback?.();
				}
			}

			if (fallbackRadius && !svgBoxFallbacks.get(drawable)?.borderInImage) {
				drawBorder({
					element: node,
					ctx: target,
					rect: dimensions,
					borderRadius: fallbackRadius,
					computedStyle,
				});
			}

			if (filterLayer && filter && fallbackRadius) {
				drawOutline({
					zoom,
					ctx: target,
					rect: dimensions,
					borderRadius: fallbackRadius,
					computedStyle,
				});
				const {
					rect,
					density,
					context: {canvas},
				} = filterLayer;
				// Canvas filter offsets are in bitmap coordinates. Apply them before
				// the destination transform rotates or stretches the filtered layer.
				const source = canvas.transferToImageBitmap();
				try {
					target.resetTransform();
					target.filter = scaleFilterLengths(filter, density * zoom);
					target.drawImage(source, 0, 0);
				} finally {
					source.close();
				}

				contextToDraw.drawImage(
					canvas,
					rect.x,
					rect.y,
					canvas.width / density,
					canvas.height / density,
				);
			}

			return;
		}

		// Handle replaced elements (img, canvas) with object-fit support
		if (node instanceof HTMLImageElement || node instanceof HTMLCanvasElement) {
			try {
				await drawReplacedElement({
					snappedCover,
					imageCropBuffer,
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
