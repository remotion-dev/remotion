import type {VisibilitySnapshot} from '../internal-state';
import type {ObjectFitResult} from './calculate-object-fit';
import {calculateObjectFit, parseObjectFit} from './calculate-object-fit';
import type {DrawFn} from './drawn-fn';
import {fitSvgIntoItsContainer} from './fit-svg-into-its-dimensions';
import {hasTranslatedBounds} from './has-translated-bounds';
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

export const drawImageThroughReadbackCanvas = ({
	drawable,
	fitted,
	context,
}: {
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

	const scratchWidth = right - left;
	const scratchHeight = bottom - top;
	if (
		context.globalCompositeOperation !== 'source-over' ||
		width <= 0 ||
		height <= 0 ||
		scratchWidth > 16384 ||
		scratchHeight > 16384 ||
		scratchWidth * scratchHeight > 16 * 1024 ** 2
	) {
		return false;
	}

	if (scratchWidth <= 0 || scratchHeight <= 0) return true;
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

// Chromium samples a canvas on the pixel center at its leading edge,
// whereas drawImage starts on the next pixel. Keep the sampling grid of
// the full bitmap, including when object-fit crops it.
const drawCanvasAtHalfPixelEdges = (
	ctx: OffscreenCanvasRenderingContext2D,
	canvas: HTMLCanvasElement,
	fit: ObjectFitResult,
) => {
	const m = ctx.getTransform();
	if (
		m.a !== m.d ||
		m.a % 1 !== 0.5 ||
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
		!edges.every((edge) => Number.isInteger(edge * 2))
	) {
		return false;
	}

	const originX = Math.fround(m.a * fit.bitmap.x + m.e);
	const originY = Math.fround(m.d * fit.bitmap.y + m.f);
	const fullWidth = fit.bitmap.width * m.a;
	const fullHeight = fit.bitmap.height * m.d;

	// A clipped trailing edge belongs to the CSS box, which rounds ties up.
	// The bitmap itself excludes a center exactly on its trailing edge.
	const left = Math.ceil(x - 0.5);
	const top = Math.ceil(y - 0.5);
	const right =
		originX + fullWidth > x + width
			? Math.round(x + width)
			: Math.ceil(x + width - 0.5);
	const bottom =
		originY + fullHeight > y + height
			? Math.round(y + height)
			: Math.ceil(y + height - 0.5);
	const clip = new Path2D();
	clip.rect(left, top, right - left, bottom - top);
	ctx.save();
	try {
		ctx.resetTransform();
		ctx.clip(clip);
		ctx.drawImage(canvas, originX, originY, fullWidth, fullHeight);
		// Extend the first texel only where drawImage left a row or column empty.
		const addColumn = x % 1 === 0.5 && fit.sourceX === 0;
		const addRow = y % 1 === 0.5 && fit.sourceY === 0;
		if (addRow) {
			ctx.drawImage(canvas, 0, 0, canvas.width, 1, originX, top, fullWidth, 1);
		}

		if (addColumn) {
			ctx.drawImage(
				canvas,
				0,
				0,
				1,
				canvas.height,
				left,
				originY,
				1,
				fullHeight,
			);
		}

		if (addRow && addColumn) {
			ctx.drawImage(canvas, 0, 0, 1, 1, left, top, 1, 1);
		}
	} finally {
		ctx.restore();
	}

	return true;
};

/**
 * Draw an image or canvas element using the object-fit CSS property.
 */
const drawReplacedElement = ({
	drawable,
	dimensions,
	computedStyle,
	contextToDraw,
}: {
	drawable: HTMLImageElement | HTMLCanvasElement;
	dimensions: DOMRect;
	computedStyle: CSSStyleDeclaration;
	contextToDraw: OffscreenCanvasRenderingContext2D;
}) => {
	const objectFit = parseObjectFit(computedStyle.objectFit);

	const intrinsicSize =
		drawable instanceof HTMLImageElement
			? {width: drawable.naturalWidth, height: drawable.naturalHeight}
			: {width: drawable.width, height: drawable.height};

	const chromiumCanvas =
		drawable instanceof HTMLCanvasElement &&
		/Chrome\/|Chromium\//.test(
			drawable.ownerDocument.defaultView?.navigator.userAgent ?? '',
		) &&
		!hasTranslatedBounds(drawable);
	const result = calculateObjectFit({
		objectFit,
		objectPosition: computedStyle.objectPosition,
		snapOrigin:
			chromiumCanvas &&
			(objectFit === 'contain' ||
				objectFit === 'cover' ||
				objectFit === 'scale-down')
				? drawable.getBoundingClientRect()
				: null,
		containerSize: {
			width: dimensions.width,
			height: dimensions.height,
			left: dimensions.left,
			top: dimensions.top,
		},
		intrinsicSize,
	});

	if (result.destWidth === 0 || result.destHeight === 0) {
		return;
	}

	if (
		drawable instanceof HTMLImageElement &&
		(/^data:image\/svg\+xml[\t\n\f\r ]*[;,]/i.test(drawable.currentSrc) ||
			(drawable.currentSrc !== '' &&
				new URL(drawable.currentSrc).pathname.toLowerCase().endsWith('.svg')))
	) {
		// SVG sources are rasterized at their concrete size; crop the destination
		// rather than indexing the SVG's intrinsic source pixels.
		const scaleX = result.destWidth / result.sourceWidth;
		const scaleY = result.destHeight / result.sourceHeight;
		const destX = result.destX - result.sourceX * scaleX;
		const destY = result.destY - result.sourceY * scaleY;
		const destWidth = intrinsicSize.width * scaleX;
		const destHeight = intrinsicSize.height * scaleY;

		const overflowsBox =
			destX < dimensions.left ||
			destY < dimensions.top ||
			destX + destWidth > dimensions.left + dimensions.width ||
			destY + destHeight > dimensions.top + dimensions.height;

		if (!overflowsBox) {
			contextToDraw.drawImage(drawable, destX, destY, destWidth, destHeight);
			return;
		}

		// Crop on a separate canvas instead of clipping this context, so that a
		// CSS filter set on this context (e.g. blur) can still extend past the box.
		const {a, b, c, d} = contextToDraw.getTransform();
		const cropWidth = Math.max(
			1,
			Math.ceil(dimensions.width * Math.hypot(a, b)),
		);
		const cropHeight = Math.max(
			1,
			Math.ceil(dimensions.height * Math.hypot(c, d)),
		);
		const crop = new OffscreenCanvas(cropWidth, cropHeight);
		const cropContext = crop.getContext('2d');
		if (!cropContext) {
			throw new Error('Could not get 2D context to crop SVG image');
		}

		cropContext.scale(
			cropWidth / dimensions.width,
			cropHeight / dimensions.height,
		);
		cropContext.drawImage(
			drawable,
			destX - dimensions.left,
			destY - dimensions.top,
			destWidth,
			destHeight,
		);
		contextToDraw.drawImage(
			crop,
			dimensions.left,
			dimensions.top,
			dimensions.width,
			dimensions.height,
		);
		return;
	}

	const previousSmoothing = contextToDraw.imageSmoothingEnabled;
	using _restoreImageSmoothing = {
		[Symbol.dispose]: () => {
			contextToDraw.imageSmoothingEnabled = previousSmoothing;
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
		drawCanvasAtHalfPixelEdges(contextToDraw, drawable, result)
	) {
		return;
	}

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
	visibility: VisibilitySnapshot,
) => {
	const domDrawFn: DrawFn = async ({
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
				drawReplacedElement({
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
