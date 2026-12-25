import {splitAtTopLevel} from './background-image-rect';
import type {BorderRadiusCorners} from './border-radius';
import {drawImageThroughReadbackCanvas} from './draw-dom-element';
import {hasLocalLayers, needsGradientRaster} from './inset-paint';
import type {Layer} from './linear-layers';
import {isWebKit} from './opacity';

// Gecko orders continuations by the direction of the line container
// (nsCSSRendering.cpp, InlineBackgroundData), even when an inline
// descendant specifies the opposite direction.
export const inlineDirection = (
	element: Element,
	style: CSSStyleDeclaration,
) => {
	if (/Firefox\//.test(navigator.userAgent)) {
		for (
			let parent = element.parentElement;
			parent;
			parent = parent.parentElement
		) {
			const container = getComputedStyle(parent);
			if (container.display !== 'inline' && container.display !== 'contents')
				return container.direction;
		}
	}

	return style.direction;
};

const fitsRaster = (width: number, height: number) =>
	width <= 8192 && height <= 8192 && width * height <= 16777216;

export const needsCssGradient = (image: string) => {
	if (!/repeating-|conic-gradient\(|radial-gradient\(/.test(image))
		return false;
	const layers = splitAtTopLevel(image, ',');
	return layers.some(
		(layer) =>
			/^(repeating-(linear|radial|conic)|conic)-gradient\(/.test(layer) ||
			(layers.length > 1 && layer.startsWith('radial-gradient(')),
	);
};

// Retain only the current image at each layer index. Animated stops replace
// their own entry without evicting static neighbors or retaining past frames.
type CachedFill = {key: string; image: HTMLImageElement};
const cache = new WeakMap<Element, CachedFill[]>();

// Chromium rasterizes a clipped canvas fill differently from a rounded
// CSS box. An SVG image paints the curve and the color in a single pass.
export const drawRoundedFill = async ({
	background,
	slices,
	ctx,
	element,
	style,
	rect,
	corners,
	filtered,
}: {
	background: {
		index: number;
		count: number;
		fill: Layer & {backgroundColor: string};
	} | null;
	slices: readonly DOMRect[] | null;
	ctx: OffscreenCanvasRenderingContext2D;
	element: Element;
	style: CSSStyleDeclaration;
	rect: DOMRect;
	corners: BorderRadiusCorners;
	filtered: boolean | null;
}) => {
	const fill = background?.fill ?? style;
	// CSS slices one continuous decoration in inline progression order.
	// Cloned decorations restart the paint at each line instead.
	if (slices) {
		if (
			style.writingMode !== 'horizontal-tb' ||
			(element.currentCSSZoom ?? 1) !== 1 ||
			!slices.length ||
			slices.some(
				(r) =>
					r.height !== slices[0].height ||
					r.width <= 0 ||
					![r.x, r.y, r.width].every(Number.isInteger),
			)
		)
			return false;
		rect = new DOMRect(
			0,
			0,
			slices.reduce((sum, r) => sum + r.width, 0),
			slices[0].height,
		);
	}

	const {width, height, left, top} = rect;
	// The layer pass paints borders separately. Preserve their widths for
	// background-origin and background-clip without painting them twice.
	const bordered = style.borderWidth !== '0px';
	const layerBorder = Boolean(background) && bordered;
	const outlined = !background && style.outlineStyle !== 'none';
	// The canvas applies the transform after rasterization. A CSS-only fill
	// has no canvas fallback if its destination is off the pixel grid.
	const rasterOnly = !outlined && needsGradientRaster(fill.backgroundImage);
	const {horizontal: rx, vertical: ry} = corners.topLeft;
	if (
		!(width > 0 && height > 0) ||
		!(
			element instanceof HTMLDivElement ||
			element instanceof HTMLSpanElement ||
			(background && rasterOnly && element instanceof HTMLElement) ||
			// A single layer is followed by the normal content pass. Only
			// whole-box replacement would discard the element's bitmap.
			(element instanceof HTMLElement &&
				!bordered &&
				!outlined &&
				style.borderRadius === '0px' &&
				needsCssGradient(fill.backgroundImage) &&
				(background !== null ||
					!element.matches(
						'img, canvas, video, audio, iframe, object, embed, input, select, textarea',
					)))
		) ||
		(bordered &&
			!layerBorder &&
			((style.borderStyle !== 'solid' && !rasterOnly) ||
				style.borderImageSource !== 'none' ||
				(!style.border && !rasterOnly) ||
				(element.currentCSSZoom ?? 1) !== 1)) ||
		(!background && style.boxShadow !== 'none') ||
		(outlined &&
			(style.outlineStyle === 'auto' || (element.currentCSSZoom ?? 1) !== 1)) ||
		// The caller applies clipping and filters to the CSS gradient image.
		(style.clipPath !== 'none' &&
			!rasterOnly &&
			!(
				style.clipPath.startsWith('inset(') &&
				!outlined &&
				!bordered &&
				style.borderRadius === '0px' &&
				fill.backgroundImage.startsWith('linear-gradient(')
			)) ||
		(!rasterOnly && !filtered && style.filter !== 'none') ||
		(!rasterOnly && style.backdropFilter !== 'none') ||
		style.maskImage !== 'none' ||
		style.mixBlendMode !== 'normal' ||
		(!rasterOnly && !/^rgba?\(/.test(fill.backgroundColor)) ||
		(!rasterOnly && ![width, height, left, top].every(Number.isInteger)) ||
		(!background &&
			!needsCssGradient(fill.backgroundImage) &&
			!/Chrome\/|Chromium\//.test(
				element.ownerDocument.defaultView?.navigator.userAgent ?? '',
			)) ||
		// The compositor applies group opacity after painting the fill and text.
		// Only reject opacity that is already on this canvas.
		ctx.globalAlpha !== 1
	)
		return false;

	// Whole-pixel translation preserves the coverage of the image.
	const matrix = ctx.getTransform();

	const aligned =
		matrix.a > 0 &&
		matrix.d === matrix.a &&
		matrix.b === 0 &&
		matrix.c === 0 &&
		(slices ||
			(Number.isInteger(left * matrix.a + matrix.e) &&
				Number.isInteger(top * matrix.d + matrix.f)));
	if (!aligned && !rasterOnly) return false;
	// Conic fills have no canvas fallback. Validate their raster dimensions
	// after scaling, since fractional CSS sizes can land on whole pixels.
	// If the requested density exceeds the budget, keep the CSS-size fill.
	const rasterScale =
		aligned &&
		(!rasterOnly ||
			(Number.isInteger(width * matrix.a) &&
				Number.isInteger(height * matrix.a) &&
				fitsRaster(width * matrix.a, height * matrix.a)))
			? matrix.a
			: 1;

	// Paint a stack and its rounded edge in one pass. Clipping each layer
	// separately increases coverage at partially transparent edge pixels.
	const gradient = fill.backgroundImage !== 'none';
	if (gradient) {
		if (
			fill.backgroundClip.includes('text') ||
			!hasLocalLayers(fill.backgroundImage) ||
			style.backgroundAttachment
				.split(',')
				.some((value) => value.trim() !== 'scroll')
		)
			return false;
	} else if (
		(!slices && matrix.a !== 1) ||
		fill.backgroundClip !== 'border-box' ||
		(!bordered && !outlined && fill.backgroundColor === 'rgba(0, 0, 0, 0)')
	)
		return false;
	// Leave room for the outline without resizing the CSS box.
	const outset = outlined
		? Math.max(
				0,
				Math.ceil(
					parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset),
				),
			)
		: 0;
	// Fractional outline padding would move the image off the device pixel grid.
	if (!Number.isInteger(outset * matrix.a)) return false;
	const direction = slices ? inlineDirection(element, style) : null;
	const clone =
		slices && style.getPropertyValue('box-decoration-break') === 'clone'
			? slices
			: null;
	const cssBox = gradient || bordered || outlined || Boolean(slices);
	const paintWidth = width + 2 * outset;
	const paintHeight = height + 2 * outset;
	// Slice in CSS pixels before applying the destination transform.
	// Rounding a scaled strip changes where the next line starts.
	// An unaligned fractional box may have no integral size at either
	// density. Map its full viewBox onto the enclosing bitmap.
	const w = slices
		? width
		: rasterOnly
			? Math.ceil(paintWidth * rasterScale)
			: paintWidth * rasterScale;
	const h = slices
		? height
		: rasterOnly
			? Math.ceil(paintHeight * rasterScale)
			: paintHeight * rasterScale;
	if (
		cssBox &&
		(!Number.isInteger(w) || !Number.isInteger(h) || !fitsRaster(w, h))
	)
		return false;
	const shape = style.getPropertyValue('corner-shape');
	const round = ['', 'round', 'superellipse(1)'].includes(shape);
	const uniform =
		rx > 0 &&
		ry > 0 &&
		round &&
		Object.values(corners).every(
			(c) => c.horizontal === rx && c.vertical === ry,
		);
	const color = fill.backgroundColor;
	const zoom = element.currentCSSZoom ?? 1;
	const simple = !cssBox && uniform && /^rgb\(\d+, \d+, \d+\)$/.test(color);
	// WebKit skips the SVG viewBox scale for absolutely positioned boxes.
	// Keep the box in normal flow with room for the outline inside foreignObject.
	const local = cssBox && isWebKit(navigator.userAgent);
	const layers = cssBox
		? {
				...(local
					? {margin: outset + 'px'}
					: {
							position: 'absolute',
							left: left / zoom + 'px',
							top: top / zoom + 'px',
						}),
				color: style.color,
				border: bordered && !rasterOnly ? style.border : undefined,
				...(bordered && rasterOnly
					? {
							borderStyle: layerBorder ? 'solid' : style.borderStyle,
							borderWidth: style.borderWidth,
							borderColor: layerBorder ? 'transparent' : style.borderColor,
						}
					: {}),
				outline: outlined ? style.outline : undefined,
				outlineOffset: style.outlineOffset,
				backgroundImage: fill.backgroundImage,
				backgroundSize: fill.backgroundSize,
				backgroundPosition: fill.backgroundPosition,
				backgroundRepeat: fill.backgroundRepeat,
				backgroundBlendMode: style.backgroundBlendMode,
				backgroundOrigin: fill.backgroundOrigin,
				backgroundClip: fill.backgroundClip,
				padding: style.padding,
				boxSizing: 'border-box',
			}
		: null;
	// A separately painted layer is already inside the caller's rounded
	// clip. Include the effective radius in the cache key if the pass changes.
	const radius = background ? '0px' : style.borderRadius;
	const key = simple
		? `rect:${width}:${height}:${rx}:${ry}:${color}`
		: `box:${zoom}:${width}:${height}:${color}:${radius}:${shape}:${w}:${h}:${JSON.stringify(layers)}:${slices ? direction + ':' + (clone?.map((r) => r.width).join(',') ?? 'slice') : ''}`;
	const entries = cache.get(element) ?? [];
	const index = background?.index ?? 0;
	const count = background?.count ?? 1;
	if (entries.length > count) entries.length = count;
	const previous = entries[index];
	let image = previous?.image;
	if (!image || previous?.key !== key) {
		let paint: string;
		if (simple) {
			paint = `<rect width="${width}" height="${height}" rx="${rx}" ry="${ry}" fill="${color}"/>`;
		} else {
			// A single SVG rect cannot describe per-corner radii or CSS corner shapes.
			// Serialize only the computed paint, never the element or its children.
			const box = document.createElement('div');
			Object.assign(box.style, {
				zoom,
				width: width / zoom + 'px',
				height: height / zoom + 'px',
				...layers,
				backgroundColor: color,
				borderRadius: radius,
			});
			// Explicit default corners serialize as a shorthand that loses the radius in WebKit.
			if (!round) box.style.setProperty('corner-shape', shape);
			let root = box;
			if (slices) {
				// Use inline paint for the same antialiasing at curved edges.
				// A zero-size font and an empty spacer reproduce the measured
				// line dimensions without transferring text or relying on its font.
				root = document.createElement('div');
				root.style.cssText =
					'white-space:nowrap;font:0px/' + height + 'px Arial';
				for (const line of (clone && direction === 'rtl'
					? [...clone].reverse()
					: clone) ?? [rect]) {
					const child = box.cloneNode(false) as HTMLDivElement;
					// A spacer has no content height. Preserve the real padding and
					// positioning area for gradients sized relative to the content box.
					if (
						fill.backgroundOrigin.includes('content-box') ||
						fill.backgroundClip.includes('content-box')
					) {
						Object.assign(child.style, {
							position: 'static',
							display: 'inline-block',
							width: line.width + 'px',
							verticalAlign: 'top',
						});
						root.appendChild(child);
						continue;
					}

					Object.assign(child.style, {
						position: 'static',
						display: 'inline',
						padding: height / 2 + 'px 0',
						fontSize: '0px',
					});
					const spacer = document.createElement('span');
					spacer.style.cssText =
						'display:inline-block;height:0;width:' + line.width + 'px';
					child.appendChild(spacer);
					root.appendChild(child);
				}
			}

			paint = `<foreignObject overflow="visible" width="${local ? paintWidth : width}" height="${local ? paintHeight : height}">${new XMLSerializer().serializeToString(root)}</foreignObject>`;
		}

		const viewBoxOrigin =
			cssBox && !local ? `${left - outset} ${top - outset}` : '0 0';
		const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"${rasterOnly ? ' preserveAspectRatio="none"' : ''} viewBox="${viewBoxOrigin} ${paintWidth} ${paintHeight}">${paint}</svg>`;
		image = new Image();
		image.src = 'data:image/svg+xml,' + encodeURIComponent(markup);
		try {
			await image.decode();
			// WebKit caches the tile raster on first paint. Initialize it on a
			// normal canvas before compositing translucent stops on the readback
			// surface. Only one pixel of the destination needs to be allocated.
			if (
				local &&
				!slices &&
				!outset &&
				fill.backgroundRepeat !== 'no-repeat' &&
				(bordered ||
					fill.backgroundSize !== 'auto' ||
					fill.backgroundPosition !== '0% 0%')
			) {
				new OffscreenCanvas(1, 1).getContext('2d')?.drawImage(image, 0, 0);
			}
		} catch {
			return false;
		}

		entries[index] = {key, image};
		cache.set(element, entries);
	}

	if (
		local &&
		!slices &&
		drawImageThroughReadbackCanvas({
			preserveOrigin: fill.backgroundImage.includes('conic-gradient('),
			context: ctx,
			drawable: image,
			fitted: {
				left: left - outset,
				top: top - outset,
				width: paintWidth,
				height: paintHeight,
			},
		})
	)
		return true;

	if (slices) {
		// Rasterize the gradient once before cropping it. WebKit dithers
		// each line independently when sampling the SVG directly.
		// Integer density keeps every source crop on a pixel boundary.
		// Inline layout can use an identity matrix for the shared CSS strip.
		// Sample the destination transform separately for WebKit's bitmap.
		const {a, b, c, d} = ctx.getTransform();
		const density =
			a === d && b === 0 && c === 0 ? Math.max(1, Math.ceil(a)) : 1;
		const strip =
			local &&
			needsCssGradient(fill.backgroundImage) &&
			fitsRaster(w * density, h * density)
				? new OffscreenCanvas(w * density, h * density)
				: null;
		const raster = strip?.getContext('2d', {willReadFrequently: true});
		try {
			const sourceScale = raster ? density : 1;
			raster?.drawImage(image, 0, 0, w * sourceScale, h * sourceScale);
			let x = 0;
			const rtl = direction === 'rtl';
			for (const line of slices) {
				const sourceX = rtl ? width - x - line.width : x;
				ctx.drawImage(
					raster?.canvas ?? image,
					sourceX * sourceScale,
					0,
					line.width * sourceScale,
					line.height * sourceScale,
					line.left,
					line.top,
					line.width,
					line.height,
				);
				x += line.width;
			}
		} finally {
			if (strip) {
				strip.width = 0;
				strip.height = 0;
			}
		}
	} else
		ctx.drawImage(image, left - outset, top - outset, paintWidth, paintHeight);
	return true;
};
