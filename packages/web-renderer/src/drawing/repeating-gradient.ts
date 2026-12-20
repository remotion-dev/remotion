import {splitAtTopLevel} from './background-image-rect';
import {
	gradientOrigins,
	drawImageThroughReadbackCanvas,
} from './draw-dom-element';
import {fitsGradientSurface} from './gradient-surface';
import {hasLocalLayers} from './inset-paint';
import {isWebKit} from './opacity';
import {svgStylesBeforeFilter} from './preserve-svg-style-selectors';
import {
	needsInlineBackground,
	turnSvgIntoDrawable,
} from './turn-svg-into-drawable';

// A comma inside a color function or between stops is not a layer boundary.
export const needsGradientImage = (image: string) =>
	image.includes('repeating-') ||
	image.includes('conic-gradient(') ||
	(image.includes('radial-gradient(') &&
		splitAtTopLevel(image, ',').length > 1);

// Keep the mounted filter intact during capture. Writing an identity
// filter into the style attribute can activate layout selectors.
export const paintingGradientGroup = new WeakSet<Element>();

export const needsGradientGroup = (element: Node, style: CSSStyleDeclaration) =>
	(element instanceof SVGSVGElement ||
		(element instanceof HTMLElement &&
			(element instanceof HTMLImageElement ||
				element instanceof HTMLCanvasElement ||
				element.hasChildNodes() ||
				style.borderWidth !== '0px' ||
				style.boxShadow !== 'none' ||
				style.outlineStyle !== 'none'))) &&
	(needsGradientImage(style.backgroundImage) ||
		style.backgroundImage.startsWith('radial-gradient('));

const initializedTileSampling = new WeakSet<Document>();
const spacedLayers = new WeakSet<HTMLImageElement>();
const images = new WeakMap<Element, {key: string; image: HTMLImageElement}>();

// Delegate tile painting to CSS, including negative stops, transparent
// periods and layered tiles. Only paint the background, never the subtree.
export const getGradientImage = async ({
	context,
	textMask,
	layout,
	element,
	style,
	rect,
	backgroundColor,
	scale,
}: {
	context: OffscreenCanvasRenderingContext2D | null;
	layout: DOMRect | null;
	textMask: boolean;
	element: Element;
	style: CSSStyleDeclaration;
	rect: DOMRect;
	backgroundColor: string;
	scale: number;
}) => {
	const {width, height} = rect;
	const original =
		element instanceof SVGSVGElement
			? svgStylesBeforeFilter.get(element)
			: undefined;
	const geometry = original ?? style;
	const {color, backgroundImage} = geometry;
	if (
		!hasLocalLayers(backgroundImage) ||
		(!textMask && geometry.backgroundClip.includes('text')) ||
		geometry.backgroundAttachment
			.split(',')
			.some((value) => value.trim() !== 'scroll')
	)
		return null;
	// A separately painted background is invisible to blend operations
	// inside the serialized SVG. Keep the two in the same image.
	if (element instanceof SVGSVGElement && needsInlineBackground(element))
		return null;
	const w = Math.ceil(width * scale);
	const h = Math.ceil(height * scale);
	if (!fitsGradientSurface(w, h)) return null;
	// WebKit clips offset content to the foreignObject bounds even with
	// visible overflow. Use its local origin there. Other engines need the
	// original CSS paint origin for rounding at sharp stops and tile edges.
	const webkit = isWebKit(navigator.userAgent);
	const left = webkit ? 0 : rect.left;
	const top = webkit ? 0 : rect.top;
	// Measured bounds include inherited zoom. Replay CSS lengths in the
	// original coordinate space so stops, tile sizes and insets scale together.
	const zoom = element.currentCSSZoom ?? 1;
	const paint = {
		zoom,
		position: 'absolute',
		left:
			(layout ? layout.left - (webkit ? rect.left : 0) : left) / zoom + 'px',
		top: (layout ? layout.top - (webkit ? rect.top : 0) : top) / zoom + 'px',
		// Adjacent tiles need hard seams. Spaced tiles have real gaps, so
		// preserve the author's sampling of fractional tile sizes.
		imageRendering: geometry.backgroundRepeat.includes('space')
			? style.imageRendering
			: 'pixelated',
		width: (layout?.width ?? width) / zoom + 'px',
		height: (layout?.height ?? height) / zoom + 'px',
		boxSizing: 'border-box',
		borderStyle: 'solid',
		borderColor: 'transparent',
		borderWidth: geometry.borderWidth,
		// A single radial gradient is still clipped by the caller.
		borderRadius: needsGradientImage(backgroundImage)
			? geometry.borderRadius
			: '0px',
		padding: geometry.padding,
		color,
		backgroundImage,
		backgroundColor: original?.backgroundColor ?? backgroundColor,
		// The caller clips this image to the actual glyph mask.
		backgroundClip: textMask ? 'border-box' : geometry.backgroundClip,
		backgroundOrigin: geometry.backgroundOrigin,
		backgroundPosition: geometry.backgroundPosition,
		backgroundSize: geometry.backgroundSize,
		backgroundRepeat: geometry.backgroundRepeat,
		backgroundBlendMode: geometry.backgroundBlendMode,
	};
	// Firefox fits the SVG to the transformed destination. Stretch only
	// for unequal scales, since changing the aspect mode also affects
	// intrinsic image dimensions and offset tile rounding in Firefox.
	const matrix =
		context && /Firefox\//.test(navigator.userAgent)
			? context.getTransform()
			: null;
	const stretch =
		w * height !== h * width ||
		(matrix !== null &&
			Math.hypot(matrix.a, matrix.b) !== Math.hypot(matrix.c, matrix.d));
	const key = JSON.stringify([w, h, left, top, width, height, stretch, paint]);
	const cached = images.get(element);
	if (cached?.key === key) return cached.image;
	const ns = 'http://www.w3.org/2000/svg';
	const svg = document.createElementNS(ns, 'svg');
	svg.setAttribute('width', String(w));
	svg.setAttribute('height', String(h));
	svg.setAttribute('viewBox', `${left} ${top} ${width} ${height}`);
	if (stretch) svg.setAttribute('preserveAspectRatio', 'none');

	const foreign = document.createElementNS(ns, 'foreignObject');
	foreign.setAttribute('overflow', 'visible');
	foreign.setAttribute('width', String(width));
	foreign.setAttribute('height', String(height));
	const box = document.createElement('div');
	Object.assign(box.style, paint);
	foreign.appendChild(box);
	svg.appendChild(foreign);
	// A page may block data images. Leave the canvas fallback available
	// and do not cache a failed load.
	const image = await turnSvgIntoDrawable(svg, new Set(), null).catch(
		() => null,
	);
	if (!image) return null;
	if (
		webkit &&
		geometry.backgroundRepeat.includes('space') &&
		backgroundImage.includes('repeating-linear-gradient(')
	) {
		spacedLayers.add(image);
		if (!initializedTileSampling.has(element.ownerDocument)) {
			// The first SVG paints on WebKit can use different sampling until the
			// accelerated and readback paths have both initialized. Prime them
			// once per document, including when the tile changes on every frame.
			let child: SVGElement = foreign;
			for (let pass = 0; pass < 4; pass++) {
				const group = document.createElementNS(ns, 'g');
				group.appendChild(child);
				svg.appendChild(group);
				child = group;
				const frame = await turnSvgIntoDrawable(svg, new Set(), null).catch(
					() => null,
				);
				if (!frame) return image;
				for (const willReadFrequently of [false, true]) {
					const tile = new OffscreenCanvas(Math.min(w, 256), Math.min(h, 256));
					try {
						const ctx = tile.getContext('2d', {willReadFrequently});
						if (!ctx) return image;
						ctx.drawImage(frame, 0, 0);
						ctx.getImageData(0, 0, 1, 1);
					} catch (err) {
						if (err instanceof DOMException && err.name === 'SecurityError')
							return image;
						throw err;
					} finally {
						tile.width = 0;
						tile.height = 0;
					}
				}
			}

			initializedTileSampling.add(element.ownerDocument);
		}
	}

	images.set(element, {key, image});
	return image;
};

// A repeated tile can use accelerated sampling even when its destination
// uses readback for the mask or filter. Rasterize the SVG at the transformed
// density so a magnified hard stop stays sharp along each axis.
export const paintGradientTile = (
	context: OffscreenCanvasRenderingContext2D,
	image: HTMLImageElement,
	rect: DOMRect,
) => {
	const {a, b, c, d} = context.getTransform();
	const width = Math.max(
		image.naturalWidth,
		Math.ceil(rect.width * Math.hypot(a, b)),
	);
	const height = Math.max(
		image.naturalHeight,
		Math.ceil(rect.height * Math.hypot(c, d)),
	);
	if (!fitsGradientSurface(width, height)) return false;
	const tile = new OffscreenCanvas(width, height);
	try {
		const source = tile.getContext('2d');
		if (!source) return false;
		source.drawImage(image, 0, 0, width, height);
		// Preserve accelerated edge sampling, then composite intersections on
		// a readback surface to avoid WebKit's one-level color dithering.
		if (spacedLayers.has(image)) {
			const readback = new OffscreenCanvas(width, height);
			try {
				const ctx = readback.getContext('2d', {willReadFrequently: true});
				if (ctx) {
					ctx.drawImage(image, 0, 0, width, height);
					source.clearRect(0, 0, width, height);
					source.drawImage(readback, 0, 0);
				}
			} finally {
				readback.width = 0;
				readback.height = 0;
			}
		}

		context.drawImage(tile, rect.left, rect.top, rect.width, rect.height);
		return true;
	} finally {
		tile.width = 0;
		tile.height = 0;
	}
};

// WebKit's accelerated SVG paint can dither flat colors. Keep accelerated
// sampling for explicitly tiled images and radial layers that repeat
// across a border or padding, where CSS uses the same sampling path.
export const drawGradientImage = (
	context: OffscreenCanvasRenderingContext2D,
	drawable: HTMLImageElement,
	rect: DOMRect,
	style: CSSStyleDeclaration,
) => {
	if (isWebKit(navigator.userAgent)) {
		const insetTile =
			(style.backgroundOrigin !== 'border-box' &&
				style.borderWidth !== '0px') ||
			(style.backgroundOrigin === 'content-box' && style.padding !== '0px');
		if (
			// Rasterize spaced tiles on their own surface so the destination's
			// readback mode does not change WebKit's sampling of hard stops.
			(style.backgroundRepeat.includes('space') ||
				(insetTile &&
					style.backgroundRepeat !== 'no-repeat' &&
					gradientOrigins.has(context.canvas))) &&
			paintGradientTile(context, drawable, rect)
		)
			return;
		const tiled =
			style.backgroundRepeat !== 'no-repeat' &&
			((style.backgroundSize !== 'auto' &&
				style.backgroundSize !== 'auto auto') ||
				style.backgroundPosition !== '0% 0%' ||
				(insetTile && style.backgroundImage.includes('radial-gradient(')));
		if (
			!tiled &&
			drawImageThroughReadbackCanvas({
				context,
				drawable,
				fitted: rect,
				preserveOrigin:
					style.backgroundImage.includes('conic-gradient(') ||
					style.borderRadius !== '0px',
			})
		)
			return;
	}

	context.drawImage(drawable, rect.left, rect.top, rect.width, rect.height);
};
