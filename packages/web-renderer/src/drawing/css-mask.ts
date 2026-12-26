import type {InternalState} from '../internal-state';
import {getBackgroundImageRect} from './background-image-rect';
import {getBoxBasedOnBackgroundClip} from './get-padding-box';
import {
	applyMaskComposite,
	type MaskImageInfo,
	isBoxClippedTiledMask,
} from './mask-image';
import {createNativeMaskSvg} from './native-mask-svg';
import {getEmbeddedRasterImage} from './raster-image-loader';
import {appendMaskResources} from './svg-mask-resources';
import {turnSvgIntoDrawable} from './turn-svg-into-drawable';

export const createCssMask = async ({
	getScaledMaskBox,
	fill,
	maskImageInfo,
	maskRect,
	precomposeRect,
	width,
	height,
	scale,
	internalState,
}: {
	getScaledMaskBox: (() => DOMRect) | null;
	fill: string | null;
	maskImageInfo: Extract<MaskImageInfo, {type: 'layers'}>;
	maskRect: DOMRect;
	precomposeRect: DOMRect;
	width: number;
	height: number;
	scale: number;
	internalState: InternalState;
}) => {
	const resources = new Set<SVGElement>();
	const intrinsicSizes: ImageBitmap[] = [];
	const images = await Promise.all(
		maskImageInfo.layers.map(async (layer, index) => {
			if (layer === null) return 'none';
			if (layer.type === 'gradient') return layer.value;
			if (layer.type === 'svg-mask') {
				if (!layer.resource) return 'linear-gradient(transparent, transparent)';
				resources.add(layer.resource);
				return `url("#${encodeURIComponent(layer.resource.id)}")`;
			}

			const {src, image} = await getEmbeddedRasterImage({
				src: layer.src,
				sourceProperty: 'mask-image',
				state: internalState.rasterImageLoaderState,
			});
			intrinsicSizes[index] = image;
			return `url("${src}")`;
		}),
	);
	const firstLayer = maskImageInfo.layers[0];
	// Firefox clips a single URL to its origin inside a foreignObject.
	// A transparent bottom layer switches to CSS layer compositing while
	// preserving the sole mask's alpha, including outside its origin.
	const expand =
		images.length === 1 &&
		firstLayer?.type === 'url' &&
		firstLayer.usesCustomBox &&
		/Firefox\//.test(navigator.userAgent);
	if (expand) images.push('linear-gradient(transparent,transparent)');
	// CSS zoom snaps the resized gradient to whole pixels before painting.
	// For a transformed radial reveal, preserve the original CSS ellipse.
	const transformGradient =
		getScaledMaskBox !== null &&
		fill === null &&
		images.length === 1 &&
		firstLayer?.type === 'gradient' &&
		firstLayer.value.startsWith('radial-gradient(') &&
		maskImageInfo.style.maskClip === 'border-box' &&
		maskImageInfo.style.maskOrigin === 'border-box' &&
		maskImageInfo.style.maskSize === 'auto' &&
		Number.isInteger(maskRect.width) &&
		Number.isInteger(maskRect.height);
	const {svg, target, white} = createNativeMaskSvg({
		ownerDocument: document,
		// A box-clipped raster tile cannot paint into the capture padding.
		// Extra paint changes software Chromium's sampling of fractional tiles.
		paintCapturePadding:
			!transformGradient && !isBoxClippedTiledMask(maskImageInfo),
		maskRect,
		precomposeRect,
		referenceRect: maskRect,
		width,
		height,
		scale: transformGradient ? 1 : scale,
	});
	await appendMaskResources(
		svg,
		resources,
		internalState.rasterImageLoaderState,
	);
	// The white child fills the padding box. Paint the border separately
	// so the child never extends past the right or bottom edge.
	Object.assign(white.style, {width: '100%', height: '100%'});
	Object.assign(target.style, maskImageInfo.style, {
		// The target is measured at the border box. Preserve its inner boxes
		// for mask-origin and mask-clip, including children of inset clips.
		boxSizing: 'border-box',
		borderStyle: 'solid',
		borderColor: 'white',
		maskImage: images.join(', '),
	});
	// Chromium skips a zero-sized raster tile inside a foreignObject,
	// leaving the target unmasked if every raster layer is empty.
	const empty = maskImageInfo.layers.every((layer, index) => {
		if (layer === null) return true;
		if (layer.type !== 'url') return false;
		// Even a zero-width origin can repeat an intrinsically sized tile
		// across a wider clip. Resolve auto and aspect ratios before testing.
		const tile = getBackgroundImageRect({
			backgroundPosition: '0px 0px',
			backgroundSize: layer.maskSize,
			backgroundRepeat: layer.maskRepeat,
			positioningArea: getBoxBasedOnBackgroundClip(
				maskRect,
				target.style,
				layer.maskOrigin,
				1,
			),
			intrinsicSize: intrinsicSizes[index],
		});
		return tile.width === 0 || tile.height === 0;
	});
	if (empty && maskImageInfo.layers.some((layer) => layer?.type === 'url'))
		target.style.display = 'none';

	if (transformGradient) {
		// The layout origin snaps before scaling around the transform origin.
		// Preserve that correction in destination pixels.
		const snapped = getScaledMaskBox();
		const left =
			(maskRect.left - precomposeRect.left) * scale +
			(snapped.left - maskRect.left);
		const top =
			(maskRect.top - precomposeRect.top) * scale +
			(snapped.top - maskRect.top);
		Object.assign(target.style, {
			left: '0px',
			top: '0px',
			transformOrigin: '0 0',
			transform: `translate(${left}px, ${top}px) scale(${scale})`,
		});
	} else if (fill !== null) {
		const left = (maskRect.left - precomposeRect.left) * scale;
		const top = (maskRect.top - precomposeRect.top) * scale;
		// Keep the subpixel part in the transform so layout cannot snap it.
		target.replaceChildren();
		target.style.backgroundColor = fill;
		target.style.left = Math.floor(left) / scale + 'px';
		target.style.top = Math.floor(top) / scale + 'px';
		target.style.transform = `translate(${(left - Math.floor(left)) / scale}px, ${(top - Math.floor(top)) / scale}px)`;
	}

	applyMaskComposite(target, expand ? 'add' : maskImageInfo.composite);
	return turnSvgIntoDrawable(svg, resources, null);
};
