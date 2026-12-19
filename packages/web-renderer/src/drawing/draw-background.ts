import type {LogLevel} from 'remotion';
import type {InternalState} from '../internal-state';
import {createLayer} from '../take-screenshot';
import {splitAtTopLevel} from './background-image-rect';
import {getBlendMode} from './calculate-transforms';
import {drawImageThroughReadbackCanvas} from './draw-dom-element';
import {getBackgroundFill, isColorTransparent} from './get-background-fill';
import {
	getBoxBasedOnBackgroundClip,
	getChromiumContentBox,
} from './get-padding-box';
import {hasPreserve3dParent} from './isolation';
import type {Layer} from './linear-layers';
import {parseUrlFunction} from './mask-image';
import {isWebKit} from './opacity';
import {
	drawGradientImage,
	paintGradientTile,
	getGradientImage,
	paintingGradientGroup,
} from './repeating-gradient';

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

export const drawBackground = async ({
	layer,
	blurred,
	hasCssTransform,
	snapGradientBox,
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
	snapGradientBox: (box: DOMRect) => DOMRect;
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
	// Padding and borders use unzoomed CSS units. Avoid reading layout
	// for plain border-box colors with no background image.
	const zoom =
		backgroundClip === 'border-box' && backgroundImage === 'none'
			? 1
			: (element.currentCSSZoom ?? 1);
	let contextToDraw = context;
	const radialText =
		backgroundClip === 'text' &&
		backgroundImage.startsWith('radial-gradient(') &&
		scale === 1 &&
		!hasCssTransform &&
		computedStyle.filter === 'none' &&
		isWebKit(navigator.userAgent) &&
		[rect.left, rect.top, rect.width, rect.height].every(Number.isInteger);

	const originalCompositeOperation = context.globalCompositeOperation;
	let offsetLeft = 0;
	let offsetTop = 0;

	using _ = {
		[Symbol.dispose]: () => {
			context.globalCompositeOperation = originalCompositeOperation;
			if (context !== contextToDraw) {
				// Keep the glyph coverage and final blend in the same precision.
				if (
					radialText &&
					drawImageThroughReadbackCanvas({
						context,
						drawable: contextToDraw.canvas,
						preserveOrigin: false,
						fitted: new DOMRect(
							offsetLeft,
							offsetTop,
							contextToDraw.canvas.width,
							contextToDraw.canvas.height,
						),
					})
				)
					return;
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
	// In Chromium a translated text mask snaps in CSS layout coordinates
	// before the transform is applied. Keep filters and non-translation
	// transforms in their own paint coordinates.
	const textMatrix =
		clipText &&
		hasCssTransform &&
		computedStyle.filter === 'none' &&
		backgroundImage.startsWith('linear-gradient(') &&
		/Chrome\/|Chromium\//.test(
			element.ownerDocument.defaultView?.navigator.userAgent ?? '',
		)
			? context.getTransform()
			: null;
	const translated =
		textMatrix &&
		textMatrix.a === scale &&
		textMatrix.d === scale &&
		textMatrix.b === 0 &&
		textMatrix.c === 0
			? textMatrix
			: null;
	const backgroundBox = translated
		? snapTextBox(rect, 1)
		: clipText && !hasCssTransform && computedStyle.filter === 'none'
			? snapTextBox(rect, scale)
			: rect;
	// Align the clip and the tile to the same layout edges before scaling.
	// WebKit also aligns the gradient under rounded, transparent borders.
	const agent = element.ownerDocument.defaultView?.navigator.userAgent ?? '';
	const snapGradient =
		!clipText &&
		!hasCssTransform &&
		backgroundImage.startsWith('linear-gradient(') &&
		((computedStyle.borderRadius === '0px' &&
			/Chrome\/|Chromium\//.test(agent)) ||
			(isWebKit(agent) && computedStyle.filter === 'none'));
	const paintBox = snapGradient ? snapGradientBox(rect) : backgroundBox;
	// Chromium snaps opposite layout edges independently before filtering.
	// Resolve padding and border insets first so rounding cannot expand empty content.
	// A fractional layout position and paint translation can add up to
	// an integer. Always separate them before snapping a visible solid.
	const snapSolid =
		backgroundColor &&
		!isColorTransparent(backgroundColor) &&
		computedStyle.clipPath === 'none' &&
		!clipText &&
		!hasCssTransform &&
		backgroundImage === 'none' &&
		computedStyle.borderRadius === '0px' &&
		/Chrome\/|Chromium\//.test(agent);
	const clippedBox =
		snapSolid && backgroundClip === 'content-box'
			? getChromiumContentBox(element, paintBox, computedStyle, zoom)
			: getBoxBasedOnBackgroundClip(
					paintBox,
					computedStyle,
					backgroundClip,
					zoom,
				);

	// DOMRect normalizes the edges of negative sizes. Quantized padding can
	// otherwise turn an empty content box into a one-pixel stripe.
	if (clippedBox.width <= 0 || clippedBox.height <= 0) return;
	const boundingRect = snapSolid ? snapGradientBox(clippedBox) : clippedBox;
	if (boundingRect.width <= 0 || boundingRect.height <= 0) {
		return;
	}

	if (clipText) {
		// An empty layer would composite the glyph mask itself on disposal.
		if (
			backgroundImage === 'none' &&
			(!backgroundColor || isColorTransparent(backgroundColor))
		) {
			return;
		}

		offsetLeft = boundingRect.left;
		offsetTop = boundingRect.top;
		const originalBackgroundClip = element.style.backgroundClip;
		const originalWebkitBackgroundClip = element.style.webkitBackgroundClip;
		element.style.backgroundClip = 'initial';
		element.style.webkitBackgroundClip = 'initial';
		if (translated) {
			// Align the final bitmap to device pixels. Glyphs retain subpixel
			// horizontal positioning, while the baseline snaps before translation.
			offsetLeft =
				(Math.round(offsetLeft * scale + translated.e) - translated.e) / scale;
			offsetTop =
				(Math.round(offsetTop * scale + translated.f) - translated.f) / scale;
		}

		// An individual Y translation is already in the measured glyph bounds.
		// Use the composited origin so the mask does not round it a second time.
		const [, translateY] = splitAtTopLevel(computedStyle.translate, ' ');
		const textLayerCutout = new DOMRect(
			offsetLeft + parentOffsetLeft,
			(Number.isInteger(scale) &&
			!internalState.disableTextSnap &&
			!translateY &&
			!internalState.textAncestorY
				? boundingRect.top
				: offsetTop) + parentOffsetTop,
			boundingRect.width,
			boundingRect.height,
		);
		const onlyBackgroundClipText = await createLayer({
			gradientOrigin: null,
			cssFilterSurface: false,
			transparent: true,
			element,
			cutout: textLayerCutout,
			logLevel,
			internalState,
			scale,
			onlyBackgroundClipText: true,
			readbackTextMask: radialText,
			waitForPageResponsiveness: null,
			onlyRoot: false,
		});
		onlyBackgroundClipText.setTransform(new DOMMatrix().scale(scale, scale));
		element.style.backgroundClip = originalBackgroundClip;
		element.style.webkitBackgroundClip = originalWebkitBackgroundClip;
		contextToDraw = onlyBackgroundClipText;
		contextToDraw.globalCompositeOperation = 'source-in';
		if (radialText) {
			const image = await getGradientImage({
				context: contextToDraw,
				layout: null,
				element,
				style: computedStyle,
				rect,
				backgroundColor,
				scale,
				textMask: true,
			});
			if (image) {
				const fitted = new DOMRect(
					rect.left - offsetLeft,
					rect.top - offsetTop,
					rect.width,
					rect.height,
				);
				if (
					computedStyle.backgroundRepeat === 'no-repeat' ||
					!paintGradientTile(contextToDraw, image, fitted)
				) {
					contextToDraw.drawImage(image, fitted.left, fitted.top);
				}

				return;
			}
		}
	}

	const positioningArea = getBoxBasedOnBackgroundClip(
		paintBox,
		computedStyle,
		backgroundImage.startsWith('linear-gradient(')
			? layer.backgroundOrigin.split(',')[0].trim()
			: layer.backgroundOrigin,
		zoom,
	);
	if (
		backgroundImage.startsWith('radial-gradient(') &&
		!clipText &&
		// WebKit needs CSS stop placement before filtering the combined image.
		((isWebKit(agent) &&
			paintingGradientGroup.has(element) &&
			element.hasChildNodes()) ||
			positioningArea.left !== boundingRect.left ||
			positioningArea.top !== boundingRect.top ||
			positioningArea.width !== boundingRect.width ||
			positioningArea.height !== boundingRect.height)
	) {
		// Snap the image edges in layout space before compositing. Firefox
		// resolves the radial stops against the original fractional CSS box.
		const tileRect = !hasCssTransform ? snapGradientBox(rect) : rect;
		const gradient = await getGradientImage({
			context,
			textMask: false,
			layout: /Firefox\//.test(agent) && tileRect !== rect ? rect : null,
			element,
			style: computedStyle,
			rect: tileRect,
			backgroundColor,
			scale,
		});
		if (gradient) {
			drawGradientImage(context, gradient, tileRect, computedStyle);
			if (element instanceof SVGSVGElement)
				internalState.visibility.paintedSvgBackgrounds.add(element);
			return;
		}
	}

	const paintFill = (
		target: OffscreenCanvasRenderingContext2D,
		fill: Awaited<ReturnType<typeof getBackgroundFill>>,
		originX: number,
		originY: number,
	) => {
		if (!fill) return;
		const previousQuality =
			backgroundImage.startsWith('linear-gradient(') &&
			layer.backgroundRepeat.includes('space')
				? target.imageSmoothingQuality
				: null;
		const previousSmoothing = target.imageSmoothingEnabled;
		using _restoreImageSmoothing = {
			[Symbol.dispose]: () => {
				target.imageSmoothingEnabled = previousSmoothing;
				if (previousQuality !== null)
					target.imageSmoothingQuality = previousQuality;
			},
		};
		if (
			computedStyle.imageRendering === 'pixelated' &&
			parseUrlFunction(backgroundImage) !== null
		) {
			target.imageSmoothingEnabled = false;
		}

		if ('bands' in fill) {
			const priorFill = target.fillStyle;
			for (const band of fill.bands) {
				target.fillStyle = band.color;
				target.fillRect(
					band.rect.left - originX,
					band.rect.top - originY,
					band.rect.width,
					band.rect.height,
				);
			}

			target.fillStyle = priorFill;
			return;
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

		// Fractional gaps need full-precision bilinear sampling in software Chromium.
		if (previousQuality !== null) target.imageSmoothingQuality = 'medium';

		const previous = target.fillStyle;
		const area = 'pattern' in fill ? fill.clip : boundingRect;
		target.fillStyle = 'pattern' in fill ? fill.pattern : fill;
		target.fillRect(
			area.left - originX,
			area.top - originY,
			area.width,
			area.height,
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
			pixelated: computedStyle.imageRendering === 'pixelated',
			backgroundImage,
			backgroundRepeat: layer.backgroundRepeat,
			internalState,
			positioningArea,
			backgroundPosition: layer.backgroundPosition,
			backgroundSize: layer.backgroundSize,
			contextToDraw: backgroundContext,
			boundingRect,
			offsetLeft: translated ? offsetLeft : boundingRect.left,
			offsetTop: translated ? offsetTop : boundingRect.top,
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
			translated ? 0 : boundingRect.left - offsetLeft,
			translated ? 0 : boundingRect.top - offsetTop,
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
		pixelated: computedStyle.imageRendering === 'pixelated',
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
