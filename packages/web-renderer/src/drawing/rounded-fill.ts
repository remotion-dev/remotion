import {scalePixelLengths, splitAtTopLevel} from './background-image-rect';
import {parseBorderRadius, type BorderRadiusCorners} from './border-radius';
import {drawBorderRadius, getShadowOutsets} from './draw-box-shadow';
import {drawRoundedRectPath} from './draw-rounded';
import {isLocalLayer} from './inset-paint';
import {parseImageSource} from './parse-image-source';
import {
	getEmbeddedUrlImage,
	type RasterImageLoaderState,
} from './raster-image-loader';

// Canvas handles ordinary linear layers and a single radial gradient.
// A repeating gradient has its own period, independent of background-repeat.
export const needsCssGradient = (style: CSSStyleDeclaration) => {
	const image = style.backgroundImage;
	if (image === 'none') return false;
	if (/repeating-(linear|radial|conic)-gradient\(/.test(image)) return true;

	if (image.includes('conic-gradient(')) return true;

	// Blend the background stack in isolation from children and the page.
	const blended =
		style.backgroundBlendMode !== 'normal' &&
		style.backgroundBlendMode
			.split(',')
			.some((mode) => mode.trim() !== 'normal');
	return (
		(blended || image.includes('radial-gradient(')) &&
		splitAtTopLevel(image, ',').length > 1
	);
};

const cache = new WeakMap<
	Element,
	{key: string; backgrounds: string[]; image: HTMLImageElement}
>();

const clonesInlineDecoration = (style: CSSStyleDeclaration) =>
	(style.getPropertyValue('box-decoration-break') ||
		style.getPropertyValue('-webkit-box-decoration-break')) === 'clone';

export const canPaintInlineShadows = (style: CSSStyleDeclaration) =>
	style.boxShadow !== 'none' &&
	style.backgroundImage === 'none' &&
	style.borderWidth === '0px' &&
	style.outlineStyle === 'none' &&
	style.writingMode === 'horizontal-tb' &&
	style.backdropFilter === 'none';

const maxSide = 8192;
const maxPixels = 16 * 1024 ** 2;

// An SVG image paints the curve and the color in a single pass.
export const drawRoundedFill = async ({
	decoration,
	backgroundColor: color,
	ctx,
	element,
	style,
	rasterImageLoaderState,
	rect,
}: {
	backgroundColor: string;
	// A null decoration paints just the background into the current layer.
	decoration: {
		slices: readonly DOMRect[] | null;
		corners: BorderRadiusCorners;
		filtered: boolean | null;
	} | null;
	ctx: OffscreenCanvasRenderingContext2D;
	element: Element;
	style: CSSStyleDeclaration;
	rasterImageLoaderState: RasterImageLoaderState;
	rect: DOMRect;
}) => {
	const slices = decoration?.slices ?? null;
	const zoom = element.currentCSSZoom ?? 1;
	const clone = slices && clonesInlineDecoration(style) ? slices : null;
	const lineShadows = slices !== null && canPaintInlineShadows(style);

	// CSS slices one continuous decoration in inline progression order.
	// Cloned decorations restart the paint at each line instead.
	if (slices && !(lineShadows && clone)) {
		if (
			style.writingMode !== 'horizontal-tb' ||
			(zoom !== 1 && !lineShadows) ||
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

	const drawStrip = (
		source: HTMLImageElement | OffscreenCanvas,
		lines: readonly DOMRect[],
		ink: ReturnType<typeof getShadowOutsets> | null,
	) => {
		const rtl = style.direction === 'rtl';
		let offset = 0;
		// Only the two unbroken edges have ink outside the line boxes.
		for (const [i, line] of lines.entries()) {
			const leftInk = ink && i === (rtl ? lines.length - 1 : 0) ? ink.x : 0;
			const rightInk =
				ink && i === (rtl ? 0 : lines.length - 1) ? ink.right : 0;
			const span = leftInk + line.width + rightInk;
			ctx.drawImage(
				source,
				rtl ? source.width - offset - span : offset,
				0,
				span,
				source.height,
				line.left - leftInk,
				line.top - (ink?.y ?? 0),
				span,
				source.height,
			);
			offset += span;
		}
	};

	if (slices && lineShadows) {
		const radius = scalePixelLengths(style.borderRadius, zoom);
		const paint = (
			target: OffscreenCanvasRenderingContext2D,
			line: DOMRect,
		) => {
			if (line.width <= 0 || line.height <= 0) return;
			const borderRadius = parseBorderRadius({
				borderRadius: radius,
				width: line.width,
				height: line.height,
			});
			const shadow = {
				element,
				ctx: target,
				computedStyle: style,
				rect: line,
				borderRadius,
			};
			drawBorderRadius({...shadow, inset: false});
			target.fillStyle = color;
			drawRoundedRectPath({
				ctx: target,
				x: line.x,
				y: line.y,
				width: line.width,
				height: line.height,
				startOffset: null,
				borderRadius,
			});
			target.fill();
			if (style.boxShadow.includes('inset'))
				drawBorderRadius({...shadow, inset: true});
		};

		// Padding can overlap the next fragment. Finish each cloned box
		// before painting the next one.
		if (clone) {
			const previousFill = ctx.fillStyle;
			try {
				for (const line of clone) paint(ctx, line);
			} finally {
				ctx.fillStyle = previousFill;
			}

			return true;
		}

		const extent = getShadowOutsets(
			scalePixelLengths(style.boxShadow, zoom),
			'ordinary',
		);
		const stripWidth = extent.x + rect.width + extent.right;
		const stripHeight = extent.y + rect.height + extent.bottom;
		if (
			stripWidth > maxSide ||
			stripHeight > maxSide ||
			stripWidth * stripHeight > maxPixels
		)
			return false;
		// Paint and blur the unbroken decoration once, then slice it.
		const strip = new OffscreenCanvas(stripWidth, stripHeight);
		try {
			const target = strip.getContext('2d');
			if (!target) return false;
			paint(target, new DOMRect(extent.x, extent.y, rect.width, rect.height));
			drawStrip(strip, slices, extent);
		} finally {
			strip.width = 0;
			strip.height = 0;
		}

		return true;
	}

	const {width, height, left, top} = rect;
	const cssGradient = needsCssGradient(style);
	if (!decoration && !cssGradient) return false;
	const bordered = style.borderWidth !== '0px';
	const outlined = decoration !== null && style.outlineStyle !== 'none';
	if (!(width > 0 && height > 0)) return false;
	if (
		decoration &&
		((bordered &&
			(style.borderStyle !== 'solid' ||
				style.borderImageSource !== 'none' ||
				!style.border ||
				(element.currentCSSZoom ?? 1) !== 1)) ||
			style.boxShadow !== 'none' ||
			(outlined &&
				(style.outlineStyle === 'auto' ||
					(element.currentCSSZoom ?? 1) !== 1)) ||
			(!decoration.filtered && style.filter !== 'none') ||
			style.backdropFilter !== 'none' ||
			style.maskImage !== 'none' ||
			style.mixBlendMode !== 'normal' ||
			(!cssGradient &&
				!slices &&
				!/Chrome\/|Chromium\//.test(
					element.ownerDocument.defaultView?.navigator.userAgent ?? '',
				)) ||
			// The compositor applies group opacity after painting the fill and text.
			// Only reject opacity that is already on this canvas.
			ctx.globalAlpha !== 1)
	)
		return false;

	// The destination transform applies after the CSS strip is sliced.
	const matrix = slices ? new DOMMatrix() : ctx.getTransform();
	if (cssGradient) {
		// The caller still needs to draw the contents of replaced elements.
		if (
			decoration &&
			(!(element instanceof HTMLElement) ||
				element instanceof HTMLImageElement ||
				element instanceof HTMLCanvasElement)
		)
			return false;
	} else if (
		!(
			element instanceof HTMLDivElement || element instanceof HTMLSpanElement
		) ||
		// A rectangular gradient is drawn through the caller's inset clip.
		(style.clipPath !== 'none' &&
			!(
				style.clipPath.startsWith('inset(') &&
				!outlined &&
				!bordered &&
				style.borderRadius === '0px' &&
				style.backgroundImage.startsWith('linear-gradient(')
			)) ||
		!/^rgba?\(/.test(style.backgroundColor) ||
		![width, height, left, top].every(Number.isInteger) ||
		matrix.a <= 0 ||
		matrix.d !== matrix.a ||
		matrix.b !== 0 ||
		matrix.c !== 0 ||
		(!slices && !Number.isInteger(left * matrix.a + matrix.e)) ||
		(!slices && !Number.isInteger(top * matrix.d + matrix.f))
	)
		return false;

	// Paint a stack and its rounded edge in one pass. Clipping each layer
	// separately increases coverage at partially transparent edge pixels.
	const gradient = style.backgroundImage !== 'none';
	const text = style.backgroundClip.includes('text');
	const backgrounds = gradient
		? splitAtTopLevel(style.backgroundImage, ',')
		: [];
	if (gradient) {
		if (
			(text &&
				(decoration ||
					style.backgroundClip
						.split(',')
						.some((clip) => clip.trim() !== 'text'))) ||
			style.backgroundAttachment
				.split(',')
				.some((value) => value.trim() !== 'scroll')
		)
			return false;

		// The SVG cannot fetch external images. Keep failed layers in place
		// so the remaining images keep their clips and blend modes.
		const urls: {index: number; url: string; density: number}[] = [];
		for (let i = 0; i < backgrounds.length; i++) {
			if (isLocalLayer(backgrounds[i])) continue;
			if (!cssGradient || backgrounds.length === 1) return false;
			const source = parseImageSource(backgrounds[i], window.devicePixelRatio);
			if (!source) return false;
			backgrounds[i] = 'none';
			if (!rasterImageLoaderState.timedOutBackgrounds.has(source.url)) {
				urls.push({index: i, ...source});
			}
		}

		if (urls.length > 0) {
			await Promise.all(
				urls.map(async ({index, url, density}) => {
					try {
						const {css} = await getEmbeddedUrlImage({
							src: url,
							density,
							state: rasterImageLoaderState,
							sourceProperty: 'background-image',
						});
						backgrounds[index] = css;
					} catch (err) {
						if (rasterImageLoaderState.signal?.aborted) throw err;
					}
				}),
			);
		}
	} else if (
		(!slices && matrix.a !== 1) ||
		style.backgroundClip !== 'border-box' ||
		(!bordered && !outlined && color === 'rgba(0, 0, 0, 0)')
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
	if (!cssGradient && !Number.isInteger(outset * matrix.a)) return false;
	const cssBox = gradient || bordered || outlined || Boolean(slices);
	const paintWidth = width + 2 * outset;
	const paintHeight = height + 2 * outset;
	// Slice in CSS pixels before applying the destination transform.
	// Rounding a scaled strip changes where the next line starts.
	let w = slices ? width : paintWidth * matrix.a;
	let h = slices ? height : paintHeight * matrix.a;
	if (cssGradient && !slices) {
		// Each transformed axis determines the raster density, even at 90°.
		w = Math.max(1, Math.round(paintWidth * Math.hypot(matrix.a, matrix.b)));
		h = Math.max(1, Math.round(paintHeight * Math.hypot(matrix.c, matrix.d)));
	}

	if (cssBox && (!Number.isInteger(w) || !Number.isInteger(h))) return false;
	if (cssBox && (w > maxSide || h > maxSide || w * h > maxPixels)) {
		if (!cssGradient || slices) return false;
		// The viewBox preserves CSS lengths when zoom exceeds the raster budget.
		w = Math.min(w, maxSide);
		h = Math.min(h, maxSide);
		if (w * h > maxPixels) {
			const factor = Math.sqrt(maxPixels / (w * h));
			w = Math.floor(w * factor);
			h = Math.floor(h * factor);
		}
	}

	const shape = style.getPropertyValue('corner-shape');
	const round = ['', 'round', 'superellipse(1)'].includes(shape);
	const rx = decoration?.corners.topLeft.horizontal ?? 0;
	const ry = decoration?.corners.topLeft.vertical ?? 0;
	const uniform =
		decoration &&
		rx > 0 &&
		ry > 0 &&
		round &&
		Object.values(decoration.corners).every(
			(c) => c.horizontal === rx && c.vertical === ry,
		);
	const simple = !cssBox && uniform && /^rgb\(\d+, \d+, \d+\)$/.test(color);
	const layers = cssBox
		? {
				// Keep the cached gradient independent of the box position.
				...(cssGradient
					? {margin: outset + 'px'}
					: {
							position: 'absolute',
							left: left / zoom + 'px',
							top: top / zoom + 'px',
						}),
				color: style.color,
				colorScheme: style.colorScheme,
				// A background still needs the border widths for positioning.
				// Leave the actual stroke and effects to the outer painter.
				...(bordered && !decoration
					? {
							borderWidth: style.borderWidth,
							borderStyle: 'solid',
							borderColor: 'transparent',
						}
					: {border: bordered ? style.border : undefined}),
				outline: outlined ? style.outline : undefined,
				outlineOffset: outlined ? style.outlineOffset : undefined,
				imageRendering: style.imageRendering,
				backgroundSize: style.backgroundSize,
				backgroundPosition: style.backgroundPosition,
				backgroundRepeat: style.backgroundRepeat,
				backgroundBlendMode: style.backgroundBlendMode,
				backgroundOrigin: style.backgroundOrigin,
				backgroundClip: text ? 'border-box' : style.backgroundClip,
				padding: style.padding,
				boxSizing: 'border-box',
			}
		: null;
	const key = simple
		? `rect:${width}:${height}:${rx}:${ry}:${color}`
		: `box:${zoom}:${width}:${height}:${color}:${style.borderRadius}:${shape}:${w}:${h}:${JSON.stringify(layers)}:${slices ? style.direction + ':' + (clone?.map((r) => r.width).join(',') ?? 'slice') : ''}`;
	const previous = cache.get(element);
	let image = previous?.image;
	// Keep encoded photos out of the serialized key on every frame.
	if (
		!image ||
		previous?.key !== key ||
		previous.backgrounds.length !== backgrounds.length ||
		backgrounds.some((layer, i) => layer !== previous.backgrounds[i])
	) {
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
				backgroundImage: backgrounds.join(', '),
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
					if (
						style.backgroundOrigin.includes('content-box') ||
						style.backgroundClip.includes('content-box')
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

			paint = `<foreignObject overflow="visible" width="${cssGradient ? paintWidth : width}" height="${cssGradient ? paintHeight : height}">${new XMLSerializer().serializeToString(root)}</foreignObject>`;
		}

		const viewBoxOrigin =
			cssBox && !cssGradient ? `${left - outset} ${top - outset}` : '0 0';
		// The two axes can have different raster scales. Fill the entire image.
		const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" preserveAspectRatio="none" viewBox="${viewBoxOrigin} ${paintWidth} ${paintHeight}">${paint}</svg>`;
		image = new Image();
		image.src = 'data:image/svg+xml,' + encodeURIComponent(markup);
		try {
			await image.decode();
		} catch {
			return false;
		}

		cache.set(element, {key, backgrounds, image});
	}

	if (slices) drawStrip(image, slices, null);
	else
		ctx.drawImage(image, left - outset, top - outset, paintWidth, paintHeight);
	return true;
};
