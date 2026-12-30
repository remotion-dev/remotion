import type {LayoutBox} from '../display-list';
import {getBiggestBoundingClientRect} from '../get-biggest-bounding-client-rect';
import type {InternalState} from '../internal-state';
import {getBackgroundImageRect, splitAtTopLevel} from './background-image-rect';
import {createCssMask} from './css-mask';
import {
	isBoxClippedTiledMask,
	type MaskImageInfo,
	needsCssTiling,
	isSingleAxisRepeat,
} from './mask-image';
import {isWebKit} from './opacity';
import {getUrlImageResource, rasterSize} from './raster-image-loader';
import type {DeviceMask} from './render-pass';
import {svgBackground} from './svg-background';
import {createSvgClipMask} from './svg-clip-mask';

// WebKit samples repeated gradients on its accelerated surface. Keep the
// software surface for untiled gradients and groups with scaled images.
const isTiledGradient = (
	info: Extract<MaskImageInfo, {type: 'layers'}>,
	maskRect: DOMRect,
) => {
	const {style} = info;
	if (
		splitAtTopLevel(style.maskOrigin, ',')[0] !== 'border-box' ||
		splitAtTopLevel(style.maskMode, ',')[0] === 'luminance' ||
		style.maskSize.includes('(')
	)
		return false;

	const repeat = splitAtTopLevel(style.maskRepeat, ',')[0];
	const {width, height} = getBackgroundImageRect({
		backgroundSize: style.maskSize,
		backgroundPosition: '0px 0px',
		positioningArea: maskRect,
		intrinsicSize: null,
	});
	const both = repeat === 'repeat' || repeat === 'repeat repeat';
	return (
		((both || repeat === 'repeat-x' || repeat === 'repeat no-repeat') &&
			width < maskRect.width) ||
		((both || repeat === 'repeat-y' || repeat === 'no-repeat repeat') &&
			height < maskRect.height)
	);
};

export const handleMask = async ({
	solidFill,
	parentCanvas,
	parentRect,
	maskImageInfo,
	maskRect,
	precomposeRect,
	tempContext,
	scale,
	internalState,
}: {
	solidFill: string | null;
	parentCanvas: OffscreenCanvas;
	parentRect: DOMRect;
	maskImageInfo: MaskImageInfo;
	maskRect: DOMRect;
	precomposeRect: DOMRect;
	tempContext: OffscreenCanvasRenderingContext2D;
	scale: number;
	internalState: InternalState;
}) => {
	if (maskImageInfo.type === 'layers') {
		// Keep the hard cutoff on the non-repeating axis of a single-axis mask.
		// Paint fractional solid edges and their mask together. Otherwise the
		// mask snaps to whole pixels over an already antialiased fill.
		const fill =
			solidFill !== null &&
			isBoxClippedTiledMask(maskImageInfo) &&
			(isSingleAxisRepeat(maskImageInfo.style.maskRepeat) ||
				!Number.isInteger((maskRect.left - precomposeRect.left) * scale) ||
				!Number.isInteger((maskRect.top - precomposeRect.top) * scale))
				? solidFill
				: null;
		const operation = fill === null ? 'destination-in' : 'copy';
		// Firefox samples a resized round tile at its position in the parent.
		// Preserve that origin inside the SVG, then crop on draw. Never inflate
		// a mask beyond the parent surface for offscreen content.
		const single =
			maskImageInfo.layers.length === 1 ? maskImageInfo.layers[0] : null;
		const align =
			single?.type === 'url' &&
			single.usesCustomBox &&
			single.maskRepeat.includes('round') &&
			fill === null &&
			/Firefox\//.test(navigator.userAgent);
		const x = Math.round((precomposeRect.left - parentRect.left) * scale);
		const y = Math.round((precomposeRect.top - parentRect.top) * scale);
		const offsetX =
			align &&
			x > 0 &&
			x + (maskRect.right - precomposeRect.left) * scale <= parentCanvas.width
				? x
				: 0;
		const offsetY =
			align &&
			y > 0 &&
			y + (maskRect.bottom - precomposeRect.top) * scale <= parentCanvas.height
				? y
				: 0;
		const groupImage = await createCssMask({
			transform: null,
			fill,
			maskImageInfo,
			maskRect,
			precomposeRect:
				offsetX || offsetY
					? new DOMRect(
							precomposeRect.x - offsetX / scale,
							precomposeRect.y - offsetY / scale,
							precomposeRect.width + offsetX / scale,
							precomposeRect.height + offsetY / scale,
						)
					: precomposeRect,
			width: offsetX
				? Math.min(parentCanvas.width, tempContext.canvas.width + offsetX)
				: tempContext.canvas.width,
			height: offsetY
				? Math.min(parentCanvas.height, tempContext.canvas.height + offsetY)
				: tempContext.canvas.height,
			scale,
			internalState,
		});
		// WebKit rounds fractional tile samples in the coordinate space of the
		// drawing surface. Rasterize siblings on the same pixel grid. Only
		// borrow the surface synchronously after the image has loaded.
		// Measure the mask at its rounded draw position. A fractional capture
		// origin can move its last pixel past the parent surface.
		if (
			isWebKit(navigator.userAgent) &&
			isBoxClippedTiledMask(maskImageInfo) &&
			x + (maskRect.left - precomposeRect.left) * scale >= 0 &&
			y + (maskRect.top - precomposeRect.top) * scale >= 0 &&
			x + (maskRect.right - precomposeRect.left) * scale <=
				parentCanvas.width &&
			y + (maskRect.bottom - precomposeRect.top) * scale <= parentCanvas.height
		) {
			const {width: layerWidth, height: layerHeight} = tempContext.canvas;
			const surface = internalState.getMaskSurface(
				parentCanvas.width,
				parentCanvas.height,
			);
			if (surface) {
				try {
					surface.imageSmoothingQuality = 'high';
					surface.drawImage(groupImage, x, y);
					tempContext.globalCompositeOperation = operation;
					tempContext.drawImage(
						surface.canvas,
						x,
						y,
						layerWidth,
						layerHeight,
						0,
						0,
						layerWidth,
						layerHeight,
					);
				} finally {
					surface.clearRect(x, y, layerWidth, layerHeight);
				}

				return;
			}
		}

		const singleGradient =
			maskImageInfo.layers.length === 1 &&
			maskImageInfo.layers[0]?.type === 'gradient';
		const mask = new OffscreenCanvas(
			tempContext.canvas.width,
			tempContext.canvas.height,
		).getContext('2d', {
			// WebKit needs a software surface for scaled images, but that surface
			// rounds gradient samples when combining two luminance masks.
			// Chromium readback rounds gradient samples, inner clip edges, luminance values and fractional gaps.
			willReadFrequently: isWebKit(navigator.userAgent)
				? !maskImageInfo.hasLuminanceGradientAndImage &&
					(!singleGradient || !isTiledGradient(maskImageInfo, maskRect))
				: !(
						singleGradient && /Chrome\/|Chromium\//.test(navigator.userAgent)
					) &&
					maskImageInfo.style.borderRadius === '0px' &&
					!maskImageInfo.layers.some(
						(layer) =>
							layer?.type === 'luminance-url' ||
							(layer?.type === 'url' && needsCssTiling(layer.maskRepeat)),
					),
		});
		if (!mask) throw new Error('Could not create mask group context');
		try {
			// Rasterize the native mask group before applying it to the content.
			mask.drawImage(groupImage, -offsetX, -offsetY);
			tempContext.globalCompositeOperation = operation;
			tempContext.drawImage(mask.canvas, 0, 0);
		} finally {
			mask.canvas.width = 0;
			mask.canvas.height = 0;
		}

		return;
	}

	const rectToFill = new DOMRect(
		(maskRect.left - precomposeRect.left) * scale,
		(maskRect.top - precomposeRect.top) * scale,
		maskRect.width * scale,
		maskRect.height * scale,
	);

	const source = await maskImageInfo.resolve();
	if (!source) {
		tempContext.clearRect(
			0,
			0,
			tempContext.canvas.width,
			tempContext.canvas.height,
		);
		return;
	}

	const resource = await getUrlImageResource({
		src: source.src,
		sourceProperty: 'mask-image',
		state: internalState.rasterImageLoaderState,
	});
	const {maskSize, maskRepeat, maskPosition} = maskImageInfo;
	if (!resource.image) {
		// A single border-box mask uses only source alpha. Lay out the SVG
		// like a background rather than assuming an intrinsic bitmap size.
		if (!maskRect.width || !maskRect.height) {
			tempContext.clearRect(
				0,
				0,
				tempContext.canvas.width,
				tempContext.canvas.height,
			);
			return;
		}

		const vector = await svgBackground({
			source: resource,
			state: internalState.rasterImageLoaderState,
			backgroundPosition: maskPosition,
			backgroundSize: maskSize,
			backgroundRepeat: maskRepeat,
			positioningArea: maskRect,
			boundingRect: maskRect,
			pixelated: false,
			colorScheme: maskImageInfo.colorScheme,
		});
		tempContext.globalCompositeOperation = 'destination-in';
		tempContext.drawImage(
			vector,
			rectToFill.left,
			rectToFill.top,
			rectToFill.width,
			rectToFill.height,
		);
		return;
	}

	const {image} = resource;
	const tile = getBackgroundImageRect({
		backgroundSize: maskSize,
		backgroundPosition: maskPosition,
		positioningArea: maskRect,
		intrinsicSize: rasterSize(image, source.density),
	});
	const {width, height} = tile;
	const imageLeft = (tile.left - precomposeRect.left) * scale;
	const imageTop = (tile.top - precomposeRect.top) * scale;

	tempContext.globalCompositeOperation = 'destination-in';
	if (width === 0 || height === 0) {
		tempContext.clearRect(
			0,
			0,
			tempContext.canvas.width,
			tempContext.canvas.height,
		);
		return;
	}

	const repetition =
		{
			'repeat repeat': 'repeat',
			'no-repeat no-repeat': 'no-repeat',
			'repeat no-repeat': 'repeat-x',
			'no-repeat repeat': 'repeat-y',
		}[maskRepeat] ?? maskRepeat;
	const imageWidth = width * scale;
	const imageHeight = height * scale;
	// A scaled repeating pattern blends opposite edges even if only one
	// tile paints the mask. Keep the pattern for interior samples.
	const coversBox =
		tile.left <= maskRect.left &&
		tile.top <= maskRect.top &&
		tile.right >= maskRect.right &&
		tile.bottom >= maskRect.bottom;
	const sx = ((maskRect.left - tile.left) * image.width) / width;
	const sy = ((maskRect.top - tile.top) * image.height) / height;
	const sw = (maskRect.width * image.width) / width;
	const sh = (maskRect.height * image.height) / height;
	const touchesEdge =
		coversBox &&
		((imageWidth > image.width && (sx < 0.5 || sx + sw > image.width - 0.5)) ||
			(imageHeight > image.height &&
				(sy < 0.5 || sy + sh > image.height - 0.5)));
	if (
		touchesEdge &&
		(sw < image.width || sh < image.height) &&
		sw > 0 &&
		sh > 0 &&
		[sx, sy, sw, sh].every(Number.isInteger)
	) {
		// drawImage's source rectangle still samples outside the crop.
		// Clamp to whole source pixels without rounding fractional positions.
		const cropped = await createImageBitmap(image, sx, sy, sw, sh);
		try {
			tempContext.drawImage(
				cropped,
				rectToFill.left,
				rectToFill.top,
				rectToFill.width,
				rectToFill.height,
			);
		} finally {
			cropped.close();
		}
	} else if (repetition === 'no-repeat' || touchesEdge) {
		tempContext.drawImage(image, imageLeft, imageTop, imageWidth, imageHeight);
	} else {
		const pattern = tempContext.createPattern(image, repetition);
		if (!pattern) {
			throw new Error('Could not create URL mask pattern');
		}

		pattern.setTransform(
			new DOMMatrix()
				.translate(imageLeft, imageTop)
				.scale(imageWidth / image.width, imageHeight / image.height),
		);
		tempContext.fillStyle = pattern;
		tempContext.fillRect(
			0,
			0,
			tempContext.canvas.width,
			tempContext.canvas.height,
		);
	}

	// Filter precomposition can extend beyond the border box. Preserve mask-clip
	// even when the pattern repeats into that expanded region.
	tempContext.save();
	tempContext.beginPath();
	tempContext.rect(0, 0, tempContext.canvas.width, tempContext.canvas.height);
	const clipLeft =
		repetition === 'no-repeat'
			? Math.max(rectToFill.left, imageLeft)
			: rectToFill.left;
	const clipTop =
		repetition === 'no-repeat'
			? Math.max(rectToFill.top, imageTop)
			: rectToFill.top;
	tempContext.rect(
		clipLeft,
		clipTop,
		repetition === 'no-repeat'
			? Math.max(
					0,
					Math.min(rectToFill.right, imageLeft + imageWidth) - clipLeft,
				)
			: rectToFill.width,
		repetition === 'no-repeat'
			? Math.max(
					0,
					Math.min(rectToFill.bottom, imageTop + imageHeight) - clipTop,
				)
			: rectToFill.height,
	);
	tempContext.clip('evenodd');
	tempContext.clearRect(
		0,
		0,
		tempContext.canvas.width,
		tempContext.canvas.height,
	);
	tempContext.restore();
};

// Use the existing group layer and SVG drawable rather than combining contours
// whose reflected winding is interpreted differently by native engines.
export const handleSvgClip = async ({
	filterRoot,
	resource,
	maskRect,
	precomposeRect,
	element: source,
	tempContext,
	backdrop,
	scale,
}: {
	filterRoot: Element | null;
	resource: SVGClipPathElement | string;
	element: HTMLElement | SVGElement | LayoutBox;
	maskRect: DOMRect;
	precomposeRect: DOMRect;
	tempContext: OffscreenCanvasRenderingContext2D;
	backdrop: OffscreenCanvasRenderingContext2D | null;
	scale: number;
}) => {
	const element = source instanceof Element ? source : source.node;
	// Gecko resolves user units at the clip definition's zoom. A sibling
	// SVG can have different zoom from the target. Basic CSS shapes always
	// resolve against the target's box.
	const zoomSource =
		typeof resource !== 'string' && navigator.userAgent.includes('Firefox/')
			? resource
			: element;
	const image = await createSvgClipMask({
		transform: null,
		element,
		zoom:
			typeof resource === 'string' || element instanceof SVGSVGElement
				? (zoomSource.currentCSSZoom ?? 1)
				: null,
		fill: null,
		resource,
		maskRect,
		precomposeRect,
		// Descendant filters contribute to the native HTML clipping reference in
		// Firefox. The clipped element's own filter and outline padding do not.
		referenceRect: getBiggestBoundingClientRect(
			source,
			{scope: 'subtree', filterRoot, includePaintOutsets: false},
			true,
		),
		width: tempContext.canvas.width,
		height: tempContext.canvas.height,
		scale,
	});
	tempContext.globalCompositeOperation = 'destination-in';
	tempContext.drawImage(image, 0, 0);
	if (backdrop) {
		backdrop.globalCompositeOperation = 'destination-in';
		backdrop.drawImage(image, 0, 0);
	}
};

export const applyDeviceMask = async ({
	mask,
	element,
	internalState,
	context,
	target,
	scale,
}: {
	mask: DeviceMask;
	element: Element;
	internalState: InternalState;
	context: OffscreenCanvasRenderingContext2D;
	target: DOMRect;
	scale: number;
}) => {
	const {resource, rect, matrix} = mask;
	// Rasterize coverage directly in the destination cutout. Rounding the
	// size of a local bitmap and stretching it shifts the mask boundary.
	const transform = new DOMMatrix()
		.scale(scale)
		.translate(-target.x, -target.y)
		.multiply(matrix)
		.translate(rect.x, rect.y);
	const geometry = {
		fill: null,
		transform,
		precomposeRect: rect,
		maskRect: rect,
		width: context.canvas.width,
		height: context.canvas.height,
		scale: 1,
	};
	const image =
		typeof resource === 'string'
			? await createSvgClipMask({
					...geometry,
					element,
					resource,
					referenceRect: rect,
					zoom: element.currentCSSZoom ?? 1,
				})
			: await createCssMask({
					...geometry,
					internalState,
					maskImageInfo: resource,
				});
	context.save();
	try {
		context.resetTransform();
		context.globalCompositeOperation = 'destination-in';
		context.drawImage(image, 0, 0);
	} finally {
		context.restore();
	}
};
