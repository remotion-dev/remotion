import type {BorderRadiusCorners} from './border-radius';
import {drawImageThroughReadbackCanvas} from './draw-dom-element';
import {hasLocalLayers} from './inset-paint';
import {isWebKit} from './opacity';
import {transformDOMRect} from './transform-rect-with-matrix';

export const hasRepeatingGradient = (image: string) =>
	/repeating-(linear|radial|conic)-gradient\(/.test(image);

const cache = new WeakMap<Element, {key: string; image: HTMLImageElement}>();

// Chromium rasterizes a clipped canvas fill differently from a rounded
// CSS box. An SVG image paints the curve and the color in a single pass.
export const drawRoundedFill = async ({
	slices,
	ctx,
	element,
	style,
	rect,
	corners,
	filtered,
}: {
	slices: readonly DOMRect[] | null;
	ctx: OffscreenCanvasRenderingContext2D;
	element: Element;
	style: CSSStyleDeclaration;
	rect: DOMRect;
	corners: BorderRadiusCorners;
	filtered: boolean | null;
}) => {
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
	const bordered = style.borderWidth !== '0px';
	const outlined = style.outlineStyle !== 'none';
	const {horizontal: rx, vertical: ry} = corners.topLeft;
	if (
		!(width > 0 && height > 0) ||
		!(
			element instanceof HTMLDivElement || element instanceof HTMLSpanElement
		) ||
		(bordered &&
			(style.borderStyle !== 'solid' ||
				style.borderImageSource !== 'none' ||
				!style.border ||
				(element.currentCSSZoom ?? 1) !== 1)) ||
		style.boxShadow !== 'none' ||
		(outlined &&
			(style.outlineStyle === 'auto' || (element.currentCSSZoom ?? 1) !== 1)) ||
		// A rectangular gradient is drawn through the caller's inset clip.
		(style.clipPath !== 'none' &&
			!(
				style.clipPath.startsWith('inset(') &&
				!outlined &&
				!bordered &&
				style.borderRadius === '0px' &&
				style.backgroundImage.startsWith('linear-gradient(')
			)) ||
		(!filtered && style.filter !== 'none') ||
		style.backdropFilter !== 'none' ||
		style.maskImage !== 'none' ||
		style.mixBlendMode !== 'normal' ||
		!/^rgba?\(/.test(style.backgroundColor) ||
		(!hasRepeatingGradient(style.backgroundImage) &&
			!/Chrome\/|Chromium\//.test(
				element.ownerDocument.defaultView?.navigator.userAgent ?? '',
			)) ||
		// The compositor applies group opacity after painting the fill and text.
		// Only reject opacity that is already on this canvas.
		ctx.globalAlpha !== 1
	)
		return false;

	const matrix = ctx.getTransform();

	const rotatedRepeat =
		(matrix.b !== 0 || matrix.c !== 0) &&
		!slices &&
		!outlined &&
		!bordered &&
		style.borderRadius === '0px' &&
		hasRepeatingGradient(style.backgroundImage);
	if (
		!rotatedRepeat &&
		(matrix.a <= 0 ||
			matrix.d !== matrix.a ||
			matrix.b !== 0 ||
			matrix.c !== 0 ||
			(!slices && !Number.isInteger(left * matrix.a + matrix.e)) ||
			(!slices && !Number.isInteger(top * matrix.d + matrix.f)))
	)
		return false;

	// Paint a stack and its rounded edge in one pass. Clipping each layer
	// separately increases coverage at partially transparent edge pixels.
	const gradient = style.backgroundImage !== 'none';
	if (gradient) {
		if (
			style.backgroundClip.includes('text') ||
			!hasLocalLayers(style.backgroundImage) ||
			style.backgroundAttachment
				.split(',')
				.some((value) => value.trim() !== 'scroll')
		)
			return false;
	} else if (
		(!slices && matrix.a !== 1) ||
		style.backgroundClip !== 'border-box' ||
		(!bordered && !outlined && style.backgroundColor === 'rgba(0, 0, 0, 0)')
	)
		return false;
	// Keep the rotated edge inside the image. Otherwise the SVG viewport
	// clips the partial coverage again when the canvas transforms it.
	const outset = rotatedRepeat
		? 2
		: outlined
			? Math.max(
					0,
					Math.ceil(
						parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset),
					),
				)
			: 0;
	// Fractional outline padding would move the image off the device pixel grid.
	const density = rotatedRepeat ? 1 : matrix.a;
	if (!Number.isInteger(outset * density)) return false;
	const clone =
		slices && style.getPropertyValue('box-decoration-break') === 'clone'
			? slices
			: null;
	const cssBox = gradient || bordered || outlined || Boolean(slices);
	const paintWidth = width + 2 * outset;
	const paintHeight = height + 2 * outset;
	// Firefox samples the SVG as a bitmap on a rotated canvas. Paint the
	// transform in CSS there, limited to the projected bounds of this box.
	const bounds =
		rotatedRepeat && navigator.userAgent.includes('Firefox/')
			? transformDOMRect({rect, matrix})
			: null;
	// CSS zoom can give the local box fractional dimensions. Only the
	// final projected viewport must be integral when CSS paints the transform.
	if (!bounds && ![width, height, left, top].every(Number.isInteger))
		return false;
	const originX = bounds ? Math.floor(bounds.left) : 0;
	const originY = bounds ? Math.floor(bounds.top) : 0;
	// Slice in CSS pixels before applying the destination transform.
	// Rounding a scaled strip changes where the next line starts.
	const w = bounds
		? Math.ceil(bounds.right) - originX
		: slices
			? width
			: paintWidth * density;
	const h = bounds
		? Math.ceil(bounds.bottom) - originY
		: slices
			? height
			: paintHeight * density;
	if (
		cssBox &&
		(w <= 0 ||
			h <= 0 ||
			!Number.isInteger(w) ||
			!Number.isInteger(h) ||
			w > 8192 ||
			h > 8192 ||
			w * h > 16777216)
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
	const color = style.backgroundColor;
	const zoom = element.currentCSSZoom ?? 1;
	const simple = !cssBox && uniform && /^rgb\(\d+, \d+, \d+\)$/.test(color);
	// WebKit skips the SVG viewBox scale for absolutely positioned boxes.
	// Keep the box in normal flow with room for the outline inside foreignObject.
	const local = cssBox && isWebKit(navigator.userAgent);
	const viewportWidth = bounds ? w : paintWidth;
	const viewportHeight = bounds ? h : paintHeight;
	const layers = cssBox
		? {
				...(bounds
					? {
							position: 'absolute',
							left: '0px',
							top: '0px',
							transformOrigin: '0 0',
							// The embedded box reapplies CSS zoom to translations.
							transform: new DOMMatrix()
								.scale(1 / zoom)
								.translate(-originX, -originY)
								.multiply(matrix)
								.translate(left, top)
								.scale(zoom)
								.toString(),
						}
					: local
						? {margin: outset / zoom + 'px'}
						: {
								position: 'absolute',
								left: left / zoom + 'px',
								top: top / zoom + 'px',
							}),
				color: style.color,
				border: bordered ? style.border : undefined,
				outline: style.outline,
				outlineOffset: style.outlineOffset,
				backgroundImage: style.backgroundImage,
				backgroundSize: style.backgroundSize,
				backgroundPosition: style.backgroundPosition,
				backgroundRepeat: style.backgroundRepeat,
				backgroundBlendMode: style.backgroundBlendMode,
				backgroundOrigin: style.backgroundOrigin,
				backgroundClip: style.backgroundClip,
				padding: style.padding,
				boxSizing: 'border-box',
			}
		: null;
	const key = simple
		? `rect:${width}:${height}:${rx}:${ry}:${color}`
		: `box:${outset}:${zoom}:${width}:${height}:${color}:${style.borderRadius}:${shape}:${w}:${h}:${JSON.stringify(layers)}:${slices ? style.direction + ':' + (clone?.map((r) => r.width).join(',') ?? 'slice') : ''}`;
	const previous = cache.get(element);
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
				borderRadius: style.borderRadius,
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
				for (const line of (clone && style.direction === 'rtl'
					? [...clone].reverse()
					: clone) ?? [rect]) {
					const child = box.cloneNode(false) as HTMLDivElement;
					// A spacer has no content height. Preserve the real padding and
					// positioning area for gradients sized relative to the content box.
					if (style.backgroundOrigin.includes('content-box')) {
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

			paint = `<foreignObject overflow="visible" width="${bounds || local ? viewportWidth : width}" height="${bounds || local ? viewportHeight : height}">${new XMLSerializer().serializeToString(root)}</foreignObject>`;
		}

		const viewBoxOrigin =
			cssBox && !local && !bounds ? `${left - outset} ${top - outset}` : '0 0';
		const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${viewBoxOrigin} ${viewportWidth} ${viewportHeight}">${paint}</svg>`;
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
				style.backgroundRepeat !== 'no-repeat' &&
				(style.backgroundSize !== 'auto' ||
					style.backgroundPosition !== '0% 0%')
			) {
				new OffscreenCanvas(1, 1).getContext('2d')?.drawImage(image, 0, 0);
			}
		} catch {
			return false;
		}

		cache.set(element, {key, image});
	}

	if (
		local &&
		!slices &&
		drawImageThroughReadbackCanvas({
			preserveOrigin: style.backgroundImage.includes('conic-gradient('),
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
		let x = 0;
		const rtl = style.direction === 'rtl';
		for (const line of slices) {
			const sourceX = rtl ? width - x - line.width : x;
			ctx.drawImage(
				image,
				sourceX,
				0,
				line.width,
				line.height,
				line.left,
				line.top,
				line.width,
				line.height,
			);
			x += line.width;
		}
	} else if (bounds) {
		ctx.save();
		try {
			ctx.resetTransform();
			ctx.drawImage(image, originX, originY);
		} finally {
			ctx.restore();
		}
	} else
		ctx.drawImage(image, left - outset, top - outset, paintWidth, paintHeight);
	return true;
};
