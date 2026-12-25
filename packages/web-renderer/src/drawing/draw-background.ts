import type {LogLevel} from 'remotion';
import type {InternalState} from '../internal-state';
import {createLayer} from '../take-screenshot';
import {splitAtTopLevel} from './background-image-rect';
import {setBorderRadius, type BorderRadiusCorners} from './border-radius';
import {getBlendMode, hasOwnFractionalScroll} from './calculate-transforms';
import {getNarrowerRect} from './clamp-rect-to-parent-bounds';
import {getBackgroundFill, isColorTransparent} from './get-background-fill';
import {
	getBoxBasedOnBackgroundClip,
	getChromiumContentBox,
} from './get-padding-box';
import {hasHardImageEdges} from './has-hard-image-edges';
import {hasPreserve3dParent} from './isolation';
import type {Layer} from './linear-layers';
import {parseUrlFunction} from './mask-image';
import {isWebKit} from './opacity';
import {parseLinearGradient} from './parse-linear-gradient';
import {drawRoundedFill, needsBlendedGradient} from './rounded-fill';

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

// Text decorations propagate without changing a descendant's computed
// text-decoration-line. Keep their foreground colors outside the mask.
const hasAncestorDecoration = (element: Element) => {
	for (
		let parent = element.parentElement;
		parent;
		parent = parent.parentElement
	) {
		if (getComputedStyle(parent).textDecorationLine !== 'none') return true;
	}

	return false;
};

const isVisibleCanvas = (element: Element, state: InternalState) => {
	if (
		!(element instanceof HTMLCanvasElement) ||
		!element.width ||
		!element.height
	)
		return false;
	const style = getComputedStyle(element);
	return (
		style.display !== 'none' &&
		(state.visibility.get(element) ?? element.style.visibility) !== 'hidden' &&
		style.opacity !== '0' &&
		element.clientWidth > 0 &&
		element.clientHeight > 0
	);
};

// Firefox snaps each line in device pixels after scaling. Rotated
// fragments have no single pair of horizontal and vertical edges.
const devicePixelBox = (box: DOMRect, {a, b, c, d, e, f}: DOMMatrix) => {
	if (b !== 0 || c !== 0 || a <= 0 || d <= 0) return box;
	const left = Math.round(box.left * a + e);
	const top = Math.round(box.top * d + f);
	return new DOMRect(
		(left - e) / a,
		(top - f) / d,
		(Math.round(box.right * a + e) - left) / a,
		(Math.round(box.bottom * d + f) - top) / d,
	);
};

// Software Chromium antialiases the clip and the fill independently.
// A canvas rectangle clip snaps to pixel centers. SVG keeps both edges.
const clippedFills = new WeakMap<
	Element,
	{markup: string; image: HTMLImageElement}
>();
const getClippedFill = async ({
	element,
	clip,
	box,
	color,
	width,
	height,
	transform,
}: {
	element: Element;
	clip: DOMRect;
	box: DOMRect;
	color: string;
	width: number;
	height: number;
	transform: DOMMatrix;
}) => {
	const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <g transform="matrix(${transform.a} 0 0 ${transform.d} ${transform.e} ${transform.f})">
   <clipPath id="c"><rect width="${clip.width}" height="${clip.height}"/></clipPath>
   <rect clip-path="url(#c)" x="${box.left - clip.left}" y="${box.top - clip.top}" width="${box.width}" height="${box.height}" fill="${color}"/>
  </g>
 </svg>`;
	const cached = clippedFills.get(element);
	if (cached?.markup === markup) return cached.image;
	const image = new Image();
	image.src = 'data:image/svg+xml,' + encodeURIComponent(markup);
	try {
		await image.decode();
	} catch {
		return null;
	}

	clippedFills.set(element, {markup, image});
	return image;
};

export const drawBackground = async ({
	maskTransform,
	inlineFragments,
	layer,
	blended,
	borderRadius,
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
	scale: exportScale,
}: {
	maskTransform: DOMMatrixReadOnly | null;
	layer: Layer;
	blended: Layer[] | null;
	borderRadius: BorderRadiusCorners;
	inlineFragments: DOMRectList | null;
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
	const clipText = backgroundClip.includes('text');
	const agent = element.ownerDocument.defaultView?.navigator.userAgent ?? '';
	const textMatrix =
		clipText &&
		hasCssTransform &&
		computedStyle.filter === 'none' &&
		/Chrome\/|Chromium\//.test(agent)
			? context.getTransform()
			: null;
	// Rasterize the mask and its fill at the same density as the foreground
	// glyphs. Keep oversized layers at export resolution.
	// A rotated group is already resampled as a single bitmap. Keep its
	// mask at the same raster density as the local stroke.
	const uniform =
		!internalState.rotatedTextLayer &&
		textMatrix &&
		textMatrix.a > 0 &&
		textMatrix.a === textMatrix.d &&
		textMatrix.b === 0 &&
		textMatrix.c === 0
			? textMatrix
			: null;
	const scale =
		uniform &&
		uniform.a !== Math.fround(exportScale) &&
		Math.max(rect.width, rect.height) * uniform.a <= 4096
			? uniform.a
			: exportScale;
	const aligned =
		uniform &&
		(internalState.textMaskLayer?.host === element ||
			scale !== exportScale ||
			(uniform.a === exportScale &&
				backgroundImage.startsWith('linear-gradient(')))
			? uniform
			: null;
	let contextToDraw = context;

	const originalCompositeOperation = context.globalCompositeOperation;
	let offsetLeft = 0;
	let offsetTop = 0;

	using _ = {
		[Symbol.dispose]: () => {
			context.globalCompositeOperation = originalCompositeOperation;
			if (context !== contextToDraw) {
				if (maskTransform) {
					// Compose the mask origin before Canvas converts the transform to
					// single precision. Cancelling the fractional layout offset afterwards
					// can change edge coverage on diagonal glyphs.
					const matrix = new DOMMatrix()
						.translate(-parentOffsetLeft, -parentOffsetTop)
						.multiply(maskTransform)
						.translate(
							parentOffsetLeft + offsetLeft,
							parentOffsetTop + offsetTop,
						);
					context.save();
					context.setTransform(matrix);
					context.drawImage(contextToDraw.canvas, 0, 0);
					context.restore();
					return;
				}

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

	// A scaled mask and its gradient share the foreground's corrected
	// local origin. Shifting just the glyphs would resample the fill.
	const scaledMask =
		clipText &&
		internalState.textPivotRoot === element &&
		hasCssTransform &&
		(context.getTransform().d !== scale ||
			Math.abs(internalState.textPivotOffsetX) >= 1 ||
			Math.abs(internalState.textPivotOffsetY) >= 1);
	const backgroundBox = scaledMask
		? new DOMRect(
				rect.x + internalState.textPivotOffsetX,
				rect.y + internalState.textPivotOffsetY,
				rect.width,
				rect.height,
			)
		: aligned
			? snapTextBox(rect, 1)
			: clipText && !hasCssTransform && computedStyle.filter === 'none'
				? snapTextBox(rect, scale)
				: rect;
	// Align the clip and the tile to the same layout edges before scaling.
	// WebKit also aligns the gradient under rounded, transparent borders.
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
	// an integer. Snap the fill in layout space even when the canvas
	// will then apply a CSS transform to the box.
	// A transformed border still uses the original rectangle. Keep its
	// background on the same edges so the fill cannot escape the stroke.
	const snapSolid =
		backgroundColor &&
		!isColorTransparent(backgroundColor) &&
		computedStyle.clipPath === 'none' &&
		!clipText &&
		(!hasCssTransform || computedStyle.borderWidth === '0px') &&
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
	const fillClip = internalState.fillClips.get(element);
	const bounds = snapSolid ? snapGradientBox(clippedBox) : clippedBox;
	const boundingRect = fillClip
		? getNarrowerRect({firstRect: bounds, secondRect: fillClip})
		: bounds;
	if (boundingRect.width <= 0 || boundingRect.height <= 0) {
		return;
	}

	// Defer a single transparent text run until its final glyph transform
	// is available. Multiple runs and layered backgrounds still need one
	// shared mask for the entire element.
	if (
		clipText &&
		computedStyle.backgroundOrigin !== 'content-box' &&
		computedStyle.backgroundAttachment === 'scroll' &&
		computedStyle.boxShadow === 'none' &&
		scale === 1 &&
		textMatrix &&
		(textMatrix.b || textMatrix.c) &&
		element.firstChild instanceof Text &&
		element.firstChild === element.lastChild &&
		backgroundImage.startsWith('linear-gradient(') &&
		computedStyle.backgroundImage === backgroundImage &&
		computedStyle.backgroundSize === 'auto' &&
		computedStyle.backgroundPosition === '0% 0%' &&
		computedStyle.backgroundBlendMode === 'normal' &&
		computedStyle.writingMode === 'horizontal-tb' &&
		computedStyle.textShadow === 'none' &&
		computedStyle.textDecorationLine === 'none' &&
		parseFloat(computedStyle.webkitTextStrokeWidth) === 0 &&
		isColorTransparent(computedStyle.webkitTextFillColor) &&
		isColorTransparent(backgroundColor) &&
		computedStyle.borderWidth === '0px' &&
		computedStyle.borderRadius === '0px' &&
		zoom === 1 &&
		!hasAncestorDecoration(element)
	) {
		const gradientInfo = parseLinearGradient(backgroundImage);
		if (gradientInfo) {
			internalState.textGradients.set(element.firstChild, {
				rect: boundingRect,
				gradientInfo,
			});
			return;
		}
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
		if (aligned) {
			// Align the final bitmap to device pixels. Glyphs retain subpixel
			// horizontal positioning, while the baseline snaps before translation.
			offsetLeft =
				(Math.round(offsetLeft * scale + aligned.e) - aligned.e) / scale;
			offsetTop =
				(Math.round(offsetTop * scale + aligned.f) - aligned.f) / scale;
		}

		// An individual Y translation is already in the measured glyph bounds.
		// Use the composited origin so the mask does not round it a second time.
		const [, translateY] = splitAtTopLevel(computedStyle.translate, ' ');
		// Scroll affects the mask origin. Each descendant separately checks
		// whether it moves with this scrollport before snapping its baseline.
		// The opacity layer may already have absorbed the CSS scale.
		// Apply the layout displacement once in local coordinates.
		const factor =
			internalState.textMaskLayer?.host === element
				? internalState.textMaskLayer.factor
				: scale / exportScale;
		const snapped = factor !== 1 && aligned ? snapGradientBox(rect) : rect;
		const textLayerCutout = new DOMRect(
			offsetLeft + parentOffsetLeft + (rect.x - snapped.x) / factor,
			(Number.isInteger(scale) &&
			!internalState.disableTextSnap &&
			internalState.textPivotY === null &&
			!hasOwnFractionalScroll(element, 'vertical') &&
			!translateY &&
			!internalState.textAncestorY
				? boundingRect.top
				: offsetTop) +
				parentOffsetTop +
				(rect.y - snapped.y) / factor,
			boundingRect.width,
			boundingRect.height,
		);
		const onlyBackgroundClipText = await createLayer({
			cssFilterSurface: false,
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
		if (
			(needsBlendedGradient(computedStyle) ||
				computedStyle.backgroundImage.includes('conic-gradient(')) &&
			computedStyle.backgroundClip
				.split(',')
				.every((clip) => clip.trim() === 'text') &&
			(await drawRoundedFill({
				ctx: contextToDraw,
				element,
				style: computedStyle,
				rect: new DOMRect(0, 0, boundingRect.width, boundingRect.height),
				corners: borderRadius,
				filtered: false,
				slices: null,
				rasterState: internalState.rasterImageLoaderState,
				textMask: true,
				paintOutline: false,
			}))
		)
			return;
	}

	const positioningArea = (image: Layer) =>
		getBoxBasedOnBackgroundClip(
			paintBox,
			computedStyle,
			image.backgroundImage.startsWith('linear-gradient(')
				? image.backgroundOrigin.split(',')[0].trim()
				: image.backgroundOrigin,
			zoom,
		);
	const paintFill = (
		target: OffscreenCanvasRenderingContext2D,
		fill: Awaited<ReturnType<typeof getBackgroundFill>>,
		{left: originX, top: originY}: {left: number; top: number},
		image: Layer,
	) => {
		if (!fill) return;
		const previousQuality =
			image.backgroundImage.startsWith('linear-gradient(') &&
			image.backgroundRepeat.includes('space')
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
			parseUrlFunction(image.backgroundImage) !== null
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

	const blendMode = getBlendMode(layer.backgroundBlendMode);
	if (
		backgroundImage !== 'none' &&
		(blended ||
			blendMode ||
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

		// CSS lists the topmost image first. The color and all lower
		// backgrounds form the backdrop, excluding the page and children.
		const stack = blended ?? [layer];
		for (let index = stack.length - 1; index >= 0; index--) {
			const image = stack[index];
			// The last layer clips the color even when its image is none.
			const separateClip = blended && image.backgroundClip !== backgroundClip;
			let finishClip;
			if (separateClip) {
				const box = getBoxBasedOnBackgroundClip(
					paintBox,
					computedStyle,
					image.backgroundClip,
					zoom,
				);
				if (box.width <= 0 || box.height <= 0) continue;
				finishClip = setBorderRadius({
					ctx: backgroundContext,
					rect: new DOMRect(
						paintBox.left - boundingRect.left,
						paintBox.top - boundingRect.top,
						paintBox.width,
						paintBox.height,
					),
					computedStyle,
					zoom,
					borderRadius,
					backgroundClip: image.backgroundClip,
					forceClipEvenWhenZero: true,
				});
			}

			using _clip = finishClip ? {[Symbol.dispose]: finishClip} : null;
			if (index === stack.length - 1) {
				backgroundContext.fillStyle = backgroundColor;
				backgroundContext.fillRect(
					0,
					0,
					boundingRect.width,
					boundingRect.height,
				);
			}

			if (image.backgroundImage === 'none') continue;
			const groupFill = await getBackgroundFill({
				pixelated: computedStyle.imageRendering === 'pixelated',
				backgroundImage: image.backgroundImage,
				backgroundRepeat: image.backgroundRepeat,
				internalState,
				positioningArea: positioningArea(image),
				backgroundPosition: image.backgroundPosition,
				backgroundSize: image.backgroundSize,
				contextToDraw: backgroundContext,
				boundingRect,
				offsetLeft: aligned ? offsetLeft : boundingRect.left,
				offsetTop: aligned ? offsetTop : boundingRect.top,
			});
			// Chrome paints the bottom image and color together inside
			// the text mask before blending the remaining images.
			backgroundContext.globalCompositeOperation =
				clipText && blended && index === stack.length - 1
					? 'source-over'
					: (getBlendMode(image.backgroundBlendMode) ?? 'source-over');
			paintFill(backgroundContext, groupFill, boundingRect, image);
		}

		contextToDraw.drawImage(
			backgroundCanvas,
			aligned ? 0 : boundingRect.left - offsetLeft,
			aligned ? 0 : boundingRect.top - offsetTop,
			backgroundCanvas.width / scale,
			backgroundCanvas.height / scale,
		);
		return;
	}

	if (backgroundColor && !isColorTransparent(backgroundColor)) {
		const x = boundingRect.left - offsetLeft;
		const y = boundingRect.top - offsetTop;
		// A scale composites the clipped fill on a transparent layer. Pure
		// translations blend directly into the backdrop; a second surface
		// rounds translucent pixels and edge coverage twice.
		const m = fillClip ? contextToDraw.getTransform() : null;
		const softwareClip = m && hasHardImageEdges();
		if (fillClip && m && (m.a !== scale || softwareClip)) {
			const left = Math.max(0, Math.floor(x * m.a + m.e));
			const top = Math.max(0, Math.floor(y * m.d + m.f));
			const width =
				Math.min(
					context.canvas.width,
					Math.ceil((x + boundingRect.width) * m.a + m.e),
				) - left;
			const height =
				Math.min(
					context.canvas.height,
					Math.ceil((y + boundingRect.height) * m.d + m.f),
				) - top;
			if (width <= 0 || height <= 0) return;
			const clipped = softwareClip
				? await getClippedFill({
						element,
						clip: fillClip,
						box: bounds,
						color: backgroundColor,
						width,
						height,
						transform: new DOMMatrix([
							m.a,
							0,
							0,
							m.d,
							(fillClip.left - offsetLeft) * m.a + m.e - left,
							(fillClip.top - offsetTop) * m.d + m.f - top,
						]),
					})
				: null;
			if (clipped && m.a === scale) {
				contextToDraw.save();
				try {
					contextToDraw.resetTransform();
					contextToDraw.drawImage(clipped, left, top);
				} finally {
					contextToDraw.restore();
				}

				return;
			}

			const surface = new OffscreenCanvas(width, height).getContext('2d');
			if (surface) {
				contextToDraw.save();
				try {
					if (clipped) {
						surface.drawImage(clipped, 0, 0);
					} else {
						surface.setTransform(m.a, 0, 0, m.d, m.e - left, m.f - top);
						surface.fillStyle = backgroundColor;
						surface.fillRect(x, y, boundingRect.width, boundingRect.height);
					}

					contextToDraw.resetTransform();
					contextToDraw.drawImage(surface.canvas, left, top);
				} finally {
					contextToDraw.restore();
					surface.canvas.width = 0;
				}

				return;
			}
		}

		const solid =
			backgroundImage === 'none' &&
			contextToDraw === context &&
			backgroundColor.startsWith('rgba(');
		const overlay =
			solid &&
			!hasCssTransform &&
			!clipText &&
			computedStyle.position === 'absolute' &&
			element.previousElementSibling !== null &&
			(isWebKit(agent) ||
				(/Chrome\/|Chromium\//.test(agent) &&
					isVisibleCanvas(element.previousElementSibling, internalState))) &&
			contextToDraw.getTransform().isIdentity;
		if (solid && (blurred || hasPreserve3dParent(element) || overlay)) {
			// Composited planes blend premultiplied pixels. A direct fill rounds
			// translucent channels differently when layers overlap.
			const ctx = internalState.getBackgroundPixel();
			ctx.clearRect(0, 0, 1, 1);
			ctx.fillStyle = backgroundColor;
			// Chromium combines color alpha and layer opacity before rounding
			// the overlay pixel. WebKit applies opacity when compositing it.
			const alpha = contextToDraw.globalAlpha;
			const combine = overlay && alpha !== 1 && !isWebKit(agent);
			if (combine) ctx.globalAlpha = alpha;
			try {
				ctx.fillRect(0, 0, 1, 1);
				if (combine) contextToDraw.globalAlpha = 1;
				contextToDraw.drawImage(
					ctx.canvas,
					x,
					y,
					boundingRect.width,
					boundingRect.height,
				);
			} finally {
				if (combine) {
					ctx.globalAlpha = 1;
					contextToDraw.globalAlpha = alpha;
				}
			}
		} else {
			const previous = contextToDraw.fillStyle;
			contextToDraw.fillStyle = backgroundColor;
			if (inlineFragments && inlineFragments.length > 1) {
				const matrix = /Firefox\//.test(agent) ? context.getTransform() : null;
				for (const line of inlineFragments) {
					const box = new DOMRect(
						line.x - parentOffsetLeft,
						line.y - parentOffsetTop,
						line.width,
						line.height,
					);
					const area = matrix
						? devicePixelBox(box, matrix)
						: snapGradientBox(box);
					contextToDraw.fillRect(
						area.left - offsetLeft,
						area.top - offsetTop,
						area.width,
						area.height,
					);
				}
			} else
				contextToDraw.fillRect(x, y, boundingRect.width, boundingRect.height);
			contextToDraw.fillStyle = previous;
		}
	}

	const backgroundFill = await getBackgroundFill({
		pixelated: computedStyle.imageRendering === 'pixelated',
		backgroundImage,
		backgroundRepeat: layer.backgroundRepeat,
		internalState,
		positioningArea: positioningArea(layer),
		backgroundPosition: layer.backgroundPosition,
		backgroundSize: layer.backgroundSize,
		contextToDraw,
		boundingRect,
		offsetLeft,
		offsetTop,
	});
	paintFill(
		contextToDraw,
		backgroundFill,
		{left: offsetLeft, top: offsetTop},
		layer,
	);

	// Clip children to the same snapped edges as the borderless fill.
	// Scaling a fractional clip can expose a strip of the background.
	if (snapSolid && hasCssTransform && backgroundClip === 'border-box')
		return boundingRect;
};
