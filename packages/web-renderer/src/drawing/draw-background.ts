import type {LogLevel} from 'remotion';
import type {InternalState} from '../internal-state';
import {createLayer} from '../take-screenshot';
import {splitAtTopLevel} from './background-image-rect';
import {getBlendMode} from './calculate-transforms';
import {getBackgroundFill, isColorTransparent} from './get-background-fill';
import {getBoxBasedOnBackgroundClip} from './get-padding-box';
import {hasPreserve3dParent} from './isolation';
import {parseUrlFunction} from './mask-image';

// Snap the edges in output pixels. Drawing a text mask back at a fractional
// origin resamples the glyphs and shifts the gradient underneath them.
const snapTextBox = (rect: DOMRect, scale: number) => {
	const left = Math.round(rect.left * scale);
	const top = Math.round(rect.top * scale);
	return new DOMRect(
		left / scale,
		top / scale,
		(Math.round(rect.right * scale) - left) / scale,
		(Math.round(rect.bottom * scale) - top) / scale,
	);
};

type Layer = Pick<
	CSSStyleDeclaration,
	| 'backgroundImage'
	| 'backgroundClip'
	| 'backgroundOrigin'
	| 'backgroundRepeat'
	| 'backgroundPosition'
	| 'backgroundSize'
>;

// Computed longhands can have different list lengths. CSS cycles each
// list independently, starting with the topmost image.
export const getLinearLayers = (style: CSSStyleDeclaration): Layer[] | null => {
	if (
		!style.backgroundImage.startsWith('linear-gradient(') ||
		!style.backgroundImage.includes('),')
	)
		return null;
	const images = splitAtTopLevel(style.backgroundImage, ',');
	if (
		images.length < 2 ||
		!images.every(
			(image) => image === 'none' || image.startsWith('linear-gradient('),
		) ||
		style.backgroundBlendMode
			.split(',')
			.some((mode) => mode.trim() !== 'normal')
	)
		return null;
	const layerValues = (value: string) => {
		const values = splitAtTopLevel(value, ',');
		return (index: number) => values[index % values.length];
	};

	const clip = layerValues(style.backgroundClip);
	const origin = layerValues(style.backgroundOrigin);
	const position = layerValues(style.backgroundPosition);
	const size = layerValues(style.backgroundSize);
	const repeat = layerValues(style.backgroundRepeat);
	return images.map((backgroundImage, index) => ({
		backgroundImage,
		backgroundClip: clip(index),
		backgroundOrigin: origin(index),
		backgroundRepeat: repeat(index),
		backgroundPosition: position(index),
		backgroundSize: size(index),
	}));
};

export const drawBackground = async ({
	layer,
	blurred,
	hasCssTransform,
	backgroundImage,
	context,
	rect,
	backgroundColor,
	backgroundClip,
	element,
	logLevel,
	internalState,
	computedStyle,
	offsetLeft: parentOffsetLeft,
	offsetTop: parentOffsetTop,
	scale,
}: {
	layer: Layer;
	blurred: boolean;
	hasCssTransform: boolean;
	backgroundImage: string;
	context: OffscreenCanvasRenderingContext2D;
	rect: DOMRect;
	backgroundColor: string;
	backgroundClip: string;
	element: HTMLElement | SVGElement;
	logLevel: LogLevel;
	internalState: InternalState;
	computedStyle: CSSStyleDeclaration;
	offsetLeft: number;
	offsetTop: number;
	scale: number;
}) => {
	let contextToDraw = context;

	const originalCompositeOperation = context.globalCompositeOperation;
	let offsetLeft = 0;
	let offsetTop = 0;

	using _ = {
		[Symbol.dispose]: () => {
			context.globalCompositeOperation = originalCompositeOperation;
			if (context !== contextToDraw) {
				context.drawImage(
					contextToDraw.canvas,
					offsetLeft,
					offsetTop,
					// The context currently has a transform of `scale(scale, scale)`, and we requested
					// a canvas with extra scale as well, dividing, since the context will multiply it again.
					contextToDraw.canvas.width / scale,
					contextToDraw.canvas.height / scale,
				);
			}
		},
	};

	const clipText = backgroundClip.includes('text');
	// Filtered and transformed layers have their own paint coordinates. Rounding the
	// local box here would shift the gradient before the layer is placed.
	const backgroundBox =
		clipText && !hasCssTransform && computedStyle.filter === 'none'
			? snapTextBox(rect, scale)
			: rect;
	const boundingRect = getBoxBasedOnBackgroundClip(
		backgroundBox,
		computedStyle,
		backgroundClip,
	);

	if (boundingRect.width <= 0 || boundingRect.height <= 0) {
		return;
	}

	if (clipText) {
		offsetLeft = boundingRect.left;
		offsetTop = boundingRect.top;
		const originalBackgroundClip = element.style.backgroundClip;
		const originalWebkitBackgroundClip = element.style.webkitBackgroundClip;
		element.style.backgroundClip = 'initial';
		element.style.webkitBackgroundClip = 'initial';
		const textLayerCutout = new DOMRect(
			boundingRect.left + parentOffsetLeft,
			boundingRect.top + parentOffsetTop,
			boundingRect.width,
			boundingRect.height,
		);
		const onlyBackgroundClipText = await createLayer({
			transparent: true,
			element,
			cutout: textLayerCutout,
			logLevel,
			internalState,
			scale,
			onlyBackgroundClipText: true,
			waitForPageResponsiveness: null,
			onlyRoot: false,
		});
		onlyBackgroundClipText.setTransform(new DOMMatrix().scale(scale, scale));
		element.style.backgroundClip = originalBackgroundClip;
		element.style.webkitBackgroundClip = originalWebkitBackgroundClip;
		contextToDraw = onlyBackgroundClipText;
		contextToDraw.globalCompositeOperation = 'source-in';
	}

	const positioningArea = getBoxBasedOnBackgroundClip(
		backgroundBox,
		computedStyle,
		backgroundImage.startsWith('linear-gradient(')
			? layer.backgroundOrigin.split(',')[0].trim()
			: layer.backgroundOrigin,
	);
	const paintFill = (
		target: OffscreenCanvasRenderingContext2D,
		fill: Awaited<ReturnType<typeof getBackgroundFill>>,
		originX: number,
		originY: number,
	) => {
		if (!fill) return;
		const previousSmoothing = target.imageSmoothingEnabled;
		using _restoreImageSmoothing = {
			[Symbol.dispose]: () => {
				target.imageSmoothingEnabled = previousSmoothing;
			},
		};
		if (
			computedStyle.imageRendering === 'pixelated' &&
			parseUrlFunction(backgroundImage) !== null
		) {
			target.imageSmoothingEnabled = false;
		}

		if ('image' in fill) {
			target.save();
			target.beginPath();
			target.rect(
				boundingRect.left - originX,
				boundingRect.top - originY,
				boundingRect.width,
				boundingRect.height,
			);
			target.clip();
			const matrix = target.getTransform();
			// Transformed native backgrounds sample in local paint coordinates.
			// Localize integer translations without changing the tile geometry.
			const localizeTranslation =
				computedStyle.imageRendering === 'pixelated' &&
				hasCssTransform &&
				matrix.a === 1 &&
				matrix.b === 0 &&
				matrix.c === 0 &&
				matrix.d === 1 &&
				Number.isInteger(matrix.e) &&
				Number.isInteger(matrix.f);
			for (const tile of fill.rects) {
				const left = Math.round(tile.left - originX);
				const top = Math.round(tile.top - originY);
				const right = Math.round(tile.right - originX);
				const bottom = Math.round(tile.bottom - originY);
				if (localizeTranslation) {
					target.translate(left, top);
					target.drawImage(fill.image, 0, 0, right - left, bottom - top);
					target.translate(-left, -top);
				} else {
					target.drawImage(fill.image, left, top, right - left, bottom - top);
				}
			}

			target.restore();
			return;
		}

		const previous = target.fillStyle;
		target.fillStyle = fill;
		target.fillRect(
			boundingRect.left - originX,
			boundingRect.top - originY,
			boundingRect.width,
			boundingRect.height,
		);
		target.fillStyle = previous;
	};

	const blendMode = getBlendMode(computedStyle.backgroundBlendMode);
	if (
		backgroundImage !== 'none' &&
		(blendMode ||
			contextToDraw !== context ||
			(!isColorTransparent(backgroundColor) &&
				typeof context.filter === 'string' &&
				context.filter !== 'none'))
	) {
		// Blend the background color and image before applying filters and text masks.
		const backgroundCanvas = new OffscreenCanvas(
			Math.ceil(boundingRect.width * scale),
			Math.ceil(boundingRect.height * scale),
		);
		const backgroundContext = backgroundCanvas.getContext('2d');
		if (!backgroundContext)
			throw new Error('Could not create background compositing context');
		backgroundContext.scale(scale, scale);
		backgroundContext.fillStyle = backgroundColor;
		backgroundContext.fillRect(0, 0, boundingRect.width, boundingRect.height);
		const groupFill = await getBackgroundFill({
			backgroundImage,
			backgroundRepeat: layer.backgroundRepeat,
			internalState,
			positioningArea,
			backgroundPosition: layer.backgroundPosition,
			backgroundSize: layer.backgroundSize,
			contextToDraw: backgroundContext,
			boundingRect,
			offsetLeft: boundingRect.left,
			offsetTop: boundingRect.top,
		});
		backgroundContext.globalCompositeOperation = blendMode ?? 'source-over';
		paintFill(
			backgroundContext,
			groupFill,
			boundingRect.left,
			boundingRect.top,
		);
		contextToDraw.drawImage(
			backgroundCanvas,
			boundingRect.left - offsetLeft,
			boundingRect.top - offsetTop,
			backgroundCanvas.width / scale,
			backgroundCanvas.height / scale,
		);
		return;
	}

	if (backgroundColor && !isColorTransparent(backgroundColor)) {
		const x = boundingRect.left - offsetLeft;
		const y = boundingRect.top - offsetTop;
		if (
			backgroundImage === 'none' &&
			contextToDraw === context &&
			backgroundColor.startsWith('rgba(') &&
			(blurred || hasPreserve3dParent(element))
		) {
			// Composited planes blend premultiplied pixels. A direct fill rounds
			// translucent channels differently when layers overlap.
			const ctx = internalState.getBackgroundPixel();
			ctx.clearRect(0, 0, 1, 1);
			ctx.fillStyle = backgroundColor;
			ctx.fillRect(0, 0, 1, 1);
			contextToDraw.drawImage(
				ctx.canvas,
				x,
				y,
				boundingRect.width,
				boundingRect.height,
			);
		} else {
			const previous = contextToDraw.fillStyle;
			contextToDraw.fillStyle = backgroundColor;
			contextToDraw.fillRect(x, y, boundingRect.width, boundingRect.height);
			contextToDraw.fillStyle = previous;
		}
	}

	const backgroundFill = await getBackgroundFill({
		backgroundImage,
		backgroundRepeat: layer.backgroundRepeat,
		internalState,
		positioningArea,
		backgroundPosition: layer.backgroundPosition,
		backgroundSize: layer.backgroundSize,
		contextToDraw,
		boundingRect,
		offsetLeft,
		offsetTop,
	});
	paintFill(contextToDraw, backgroundFill, offsetLeft, offsetTop);
};
