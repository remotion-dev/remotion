import type {InternalState} from '../internal-state';
import type {MaskImageInfo} from './mask-image';
import {createNativeMaskSvg} from './native-mask-svg';
import {getRasterImageDataUrl} from './raster-image-loader';
import {appendMaskResources} from './svg-mask-resources';
import {turnSvgIntoDrawable} from './turn-svg-into-drawable';

export const createCssMask = async ({
	maskImageInfo,
	maskRect,
	precomposeRect,
	width,
	height,
	scale,
	internalState,
}: {
	maskImageInfo: Extract<MaskImageInfo, {type: 'layers'}>;
	maskRect: DOMRect;
	precomposeRect: DOMRect;
	width: number;
	height: number;
	scale: number;
	internalState: InternalState;
}) => {
	const resources = new Set<SVGElement>();
	const images = await Promise.all(
		maskImageInfo.layers.map(async (layer) => {
			if (layer === null) return 'none';
			if (layer.type === 'gradient') return layer.value;
			if (layer.type === 'svg-mask') {
				if (!layer.resource) return 'linear-gradient(transparent, transparent)';
				resources.add(layer.resource);
				return `url("#${encodeURIComponent(layer.resource.id)}")`;
			}

			const src = await getRasterImageDataUrl({
				src: layer.src,
				sourceProperty: 'mask-image',
				state: internalState.rasterImageLoaderState,
			});
			return `url("${src}")`;
		}),
	);
	const {svg, target} = createNativeMaskSvg({
		ownerDocument: document,
		maskRect,
		precomposeRect,
		referenceRect: maskRect,
		width,
		height,
		scale,
	});
	await appendMaskResources(
		svg,
		resources,
		internalState.rasterImageLoaderState,
	);
	Object.assign(target.style, maskImageInfo.style, {
		maskImage: images.join(', '),
	});
	const {composite} = maskImageInfo;
	if (CSS.supports('mask-composite', composite)) {
		target.style.maskComposite = composite;
	} else {
		// Chromium serializes WebkitMaskComposite as an invalid unprefixed
		// declaration. Keep the prefix in the SVG by writing this attribute last.
		target.setAttribute(
			'style',
			target.style.cssText + '; -webkit-mask-composite: ' + composite + ';',
		);
	}

	return turnSvgIntoDrawable(svg, resources, null);
};
