import type {InternalState} from '../internal-state';
import {
	getBackgroundImageRect,
	parseLengthPercentage,
	splitAtTopLevel,
} from './background-image-rect';
import {getBoxBasedOnBackgroundClip, getPaddingBox} from './get-padding-box';
import {
	applyMaskComposite,
	type MaskImageInfo,
	isBoxClippedTiledMask,
	isGradientMask,
} from './mask-image';
import {createNativeMaskSvg} from './native-mask-svg';
import {getEmbeddedUrlImage} from './raster-image-loader';
import {appendMaskResources} from './svg-mask-resources';
import {turnSvgIntoDrawable} from './turn-svg-into-drawable';

export const createCssMask = async ({
	transform,
	fill,
	maskImageInfo,
	maskRect,
	precomposeRect,
	width,
	height,
	scale,
	internalState,
}: {
	transform: DOMMatrix | null;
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
	const intrinsicSizes: ({width: number; height: number} | null)[] = [];
	const images = await Promise.all(
		maskImageInfo.layers.map(async (layer, index) => {
			if (layer === null) return 'none';
			if (layer.type === 'gradient') return layer.value;
			if (layer.type === 'svg-mask') {
				if (!layer.resource) return 'linear-gradient(transparent, transparent)';
				resources.add(layer.resource);
				return `url("#${encodeURIComponent(layer.resource.id)}")`;
			}

			const source = await layer.resolve();
			if (!source) return 'linear-gradient(transparent, transparent)';
			const {css, intrinsicSize} = await getEmbeddedUrlImage({
				src: source.src,
				density: source.density,
				sourceProperty: 'mask-image',
				state: internalState.rasterImageLoaderState,
			});
			intrinsicSizes[index] = intrinsicSize;
			return css;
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
	// Resolve gradients and their absolute lengths in the original CSS box.
	// Scaling the finished mask keeps auto, percentages and lengths equivalent.
	const gradient = scale !== 1 && isGradientMask(maskImageInfo);
	const {svg, target, white} = createNativeMaskSvg({
		transform,
		ownerDocument: document,
		// A box-clipped raster tile cannot paint into the capture padding.
		// Extra paint changes software Chromium's sampling of fractional tiles.
		paintCapturePadding: !gradient && !isBoxClippedTiledMask(maskImageInfo),
		maskRect,
		precomposeRect,
		referenceRect: maskRect,
		width,
		height,
		scale: gradient ? 1 : scale,
	});

	await appendMaskResources(
		svg,
		resources,
		internalState.rasterImageLoaderState,
	);
	Object.assign(target.style, maskImageInfo.style, {
		// The target is measured at the border box. Preserve its inner boxes
		// for mask-origin and mask-clip, including children of inset clips.
		boxSizing: 'border-box',
		borderStyle: 'solid',
		borderColor: 'white',
		maskImage: images.join(', '),
	});
	if (gradient) {
		const dx = (maskRect.x - precomposeRect.x) * scale;
		const dy = (maskRect.y - precomposeRect.y) * scale;
		Object.assign(target.style, {
			top: '0px',
			left: '0px',
			transformOrigin: '0 0',
			transform: `translate(${dx}px, ${dy}px) scale(${scale})`,
		});
		// A transform makes the target the containing block for fixed paint.
		// Cover the capture in local coordinates so no-clip includes overflow.
		const padding = getPaddingBox(maskRect, target.style, 1);
		Object.assign(white.style, {
			left: `${precomposeRect.left - padding.left}px`,
			top: `${precomposeRect.top - padding.top}px`,
			width: `${precomposeRect.width}px`,
			height: `${precomposeRect.height}px`,
		});
	} else {
		// The border and capture padding are painted separately.
		Object.assign(white.style, {width: '100%', height: '100%'});
	}

	// Chromium skips a zero-sized image tile inside a foreignObject,
	// leaving the target unmasked if every image layer is empty.
	const empty = maskImageInfo.layers.every((layer, index) => {
		if (layer === null) return true;
		if (layer.type !== 'url') return false;
		const intrinsicSize = intrinsicSizes[index];
		if (!intrinsicSize) {
			// An SVG can lack intrinsic dimensions, but either explicit zero
			// axis makes the tile empty regardless of the other axis.
			return splitAtTopLevel(layer.maskSize, ' ').some(
				(axis) => parseLengthPercentage(axis)?.value === 0,
			);
		}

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
			intrinsicSize,
		});
		return tile.width === 0 || tile.height === 0;
	});
	if (empty && maskImageInfo.layers.some((layer) => layer?.type === 'url'))
		target.style.display = 'none';

	if (fill !== null) {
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
