import {
	usesRadialClip,
	getBackdropGradients,
	maxBackdropRadius,
} from './backdrop-gradients';
import {scalePixelLengths} from './background-image-rect';
import {getShadowOutsets} from './draw-box-shadow';
import {hasHardImageEdges} from './has-hard-image-edges';

export const canRoundBackdrop = (
	style: CSSStyleDeclaration,
	radius: number,
	scale: number,
	allowFractionalBorder: boolean | null,
) =>
	/^\d+(?:\.\d+)?px$/.test(style.borderRadius) &&
	radius > 0 &&
	radius <= maxBackdropRadius &&
	style.backgroundImage === 'none' &&
	style.backgroundClip === 'border-box' &&
	(style.borderWidth === '0px' ||
		(style.borderStyle === 'solid' &&
			/^\d+px$/.test(style.borderWidth) &&
			(allowFractionalBorder ||
				Number.isInteger(parseFloat(style.borderWidth) * scale)) &&
			/^rgba?\([\d., ]+\)$/.test(style.borderColor) &&
			style.borderImageSource === 'none')) &&
	['', 'round', 'superellipse(1)'].includes(
		style.getPropertyValue('corner-shape'),
	) &&
	/^rgba?\([\d., ]+\)$/.test(style.backgroundColor);

export type BackdropBorder = {css: string; scale: number};

type CornerClip = {
	radial: boolean;
	gradients: Float32Array | null;
};

// Chromium's accelerated compositor evaluates the circle at pixel centers.
const cornerCoverage = (
	x: number,
	y: number,
	radius: number,
	{gradients, radial}: CornerClip,
) => {
	const dx = Math.abs(radius - x - 0.5);
	const dy = Math.abs(radius - y - 0.5);
	// Chromium 158 uses signed distance from the circle. Chromium 159
	// normalizes the implicit curve by its screen-space gradient instead.
	if (radial) {
		const squared = dx * dx + dy * dy;
		if (squared > (radius + 0.5) ** 2) return 0;
		if (squared < (radius - 0.5) ** 2) return 1;
		if (gradients) return gradients[(dy - 0.5) * maxBackdropRadius + dx - 0.5];
		const r = radius + 0.5;
		const scale = Math.fround(1 / r);
		const u = Math.fround(dx * scale);
		const v = Math.fround(dy * scale);
		const dot = Math.fround(Math.fround(u * u) + Math.fround(v * v));
		return Math.fround(r * (1 - Math.fround(Math.sqrt(dot))));
	}

	const distance = radius * radius - dx * dx - dy * dy;
	const gradient = 2 * (dx + dy);
	if (gradient === 0) return 1;
	const {fround} = Math;
	const inverse = gradients?.[dx + dy - 1] ?? fround(1 / gradient);
	const inside = fround(0.5 + distance * inverse);
	// Chromium clears the inverse clip. Preserve both rounding steps.
	return 1 - fround(1 - inside);
};

export type BackdropCaption = {
	overflow: {left: number; top: number; right: number; bottom: number} | null;
	element: Element;
	draw: (context: OffscreenCanvasRenderingContext2D) => Promise<void> | void;
};

type SampleEdges = (
	points: readonly (readonly [number, number])[],
) => Uint8ClampedArray | null;

const maskCorners = ({
	paint,
	radius: curve,
	mask,
	clip,
	foreground,
	offsetX,
	offsetY,
	sampleEdges,
}: {
	paint: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
	radius: number;
	mask: OffscreenCanvas | null;
	clip: CornerClip;
	foreground: OffscreenCanvasRenderingContext2D | null;
	offsetX: number;
	offsetY: number;
	sampleEdges: SampleEdges | null;
}) => {
	const {width, height} = paint.canvas;
	// The corner atlas needs whole pixels. Measure coverage against the
	// original curve, reflecting each corner into the top-left quadrant.
	const radius = Math.ceil(curve);
	const size = 2 * radius;

	const corners = new OffscreenCanvas(size, size);
	const atlas = corners.getContext('2d');
	if (!atlas) return false;
	const offsets = [0, radius];
	const coordinate = (i: number) => Math.min(i, size - 1 - i, curve - 0.5);
	try {
		const readCorners = (source: OffscreenCanvas | HTMLCanvasElement) => {
			atlas.clearRect(0, 0, size, size);
			for (const x of offsets) {
				for (const y of offsets) {
					atlas.drawImage(
						source,
						x ? width - radius : 0,
						y ? height - radius : 0,
						radius,
						radius,
						x,
						y,
						radius,
						radius,
					);
				}
			}

			return atlas.getImageData(0, 0, size, size);
		};

		let image: ImageData;
		try {
			image = readCorners(paint.canvas);
		} catch (error) {
			if (error instanceof DOMException && error.name === 'SecurityError')
				return false;
			throw error;
		}

		const softwareMask = mask ? readCorners(mask).data : null;
		const {data} = image;
		// When overflowing content expands the layer, the analytic clip covers
		// a pixel outside each exposed tangent. Blur mirrors the edge of
		// the panel, but a color filter reads the adjacent backdrop pixel.
		if (
			foreground &&
			!clip.radial &&
			!mask &&
			(foreground.canvas.width > width || foreground.canvas.height > height)
		) {
			const coverage = cornerCoverage(-1, coordinate(radius - 1), curve, clip);
			const points = [
				[-1, radius - 1],
				[width - radius, -1],
				[width, height - radius],
				[radius - 1, height],
			] as const;
			const outside = sampleEdges?.(points);
			const edge = (index: number, x: number, y: number) => {
				const [toX, toY] = points[index];
				const start = 4 * (y * size + x);
				const pixel = foreground.createImageData(1, 1);
				const alpha = Math.round(255 * coverage);
				if (!alpha) return;
				for (let c = 0; c < 3; c++)
					pixel.data[c] =
						(Math.round(
							(outside?.[index * 4 + c] ?? data[start + c]) * coverage,
						) *
							255) /
						alpha;
				pixel.data[3] = alpha;
				// Blend behind the shadow just like the interior of the panel.
				// Putting the pixel directly on the foreground would replace its shadow.
				atlas.putImageData(pixel, 0, 0);
				foreground.drawImage(
					atlas.canvas,
					0,
					0,
					1,
					1,
					toX + offsetX,
					toY + offsetY,
					1,
					1,
				);
			};

			if (offsetX > 0) {
				edge(0, 0, radius - 1);
			}

			if (offsetY > 0) edge(1, radius, 0);
			if (foreground.canvas.width > width + offsetX) edge(2, size - 1, radius);
			if (foreground.canvas.height > height + offsetY)
				edge(3, radius - 1, size - 1);
		}

		const {fround} = Math;
		for (let y = 0; y < size; y++)
			for (let x = 0; x < size; x++) {
				const offset = 4 * (y * size + x);
				const coverage = softwareMask
					? softwareMask[offset + 3] / 255
					: cornerCoverage(coordinate(x), coordinate(y), curve, clip);
				if (coverage >= 1) continue;
				const sourceAlpha = data[offset + 3];
				// ImageData exposes straight color. Apply coverage to premultiplied
				// channels and alpha before returning to straight color.
				const maskAlpha = Math.round(255 * Math.max(0, coverage));
				// Software uses an integer multiplier from 1 to 256.
				const cover = (value: number) =>
					softwareMask
						? (value * (maskAlpha + 1)) >> 8
						: Math.round(255 * fround(fround(value / 255) * coverage));
				const alpha = sourceAlpha === 255 ? maskAlpha : cover(sourceAlpha);
				data[offset + 3] = alpha;
				if (!alpha) continue;
				for (let channel = offset; channel < offset + 3; channel++) {
					const value =
						sourceAlpha === 255
							? data[channel]
							: Math.round((data[channel] * sourceAlpha) / 255);
					data[channel] = (255 * cover(value)) / alpha;
				}
			}

		for (const x of offsets)
			for (const y of offsets) {
				paint.putImageData(
					image,
					x ? width - size : 0,
					y ? height - size : 0,
					x,
					y,
					radius,
					radius,
				);
			}

		return true;
	} finally {
		corners.width = 0;
		corners.height = 0;
	}
};

export const drawRoundedBackdrop = async ({
	clipFarEdges,
	paint,
	context,
	left,
	top,
	radius,
	tint,
	border,
	shadow,
	sampleEdges,
	paintCaption,
}: {
	paint: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
	context: OffscreenCanvasRenderingContext2D;
	left: number;
	top: number;
	radius: number;
	tint: string;
	border: BackdropBorder | null;
	shadow: string | null;
	sampleEdges: SampleEdges | null;
	clipFarEdges: boolean | null;
	paintCaption: BackdropCaption | null;
}) => {
	const {width, height} = paint.canvas;
	if (radius * 2 > Math.min(width, height)) return false;
	const software = hasHardImageEdges();
	const {x, y, right, bottom} = getShadowOutsets(shadow ?? 'none', 'backdrop');
	if (shadow && (width + x + right > 4096 || height + y + bottom > 4096))
		return false;
	const tinted =
		Boolean(shadow) || Boolean(border) || tint !== 'rgba(0, 0, 0, 0)';
	// Clip antialiasing can extend by one device pixel when layout
	// overflow makes the foreground larger than the panel.
	// Software Chromium clips thin border coverage at the right and bottom
	// edges. Leave a device pixel free in both the SVG and the paint surface.
	const padding = software && border ? 1 : 0;
	// On software Chromium, composite overflowing glyphs through the same
	// transparent surface as the caption to preserve edge rounding. Keep
	// unbounded scroll dimensions from driving the allocation.
	const extra = (
		scroll: number,
		extent: number,
		outset: number,
		visible: number,
	) => {
		if (scroll <= extent) return 0;
		if (!software) return 1;
		return Math.max(
			0,
			Math.min(
				Math.min(scroll, visible) - extent,
				4096 - extent - outset - padding,
			),
		);
	};

	const extraX = paintCaption
		? extra(
				paintCaption.element.scrollWidth,
				width,
				x + right,
				context.canvas.width - left,
			)
		: 0;
	const extraY = paintCaption
		? extra(
				paintCaption.element.scrollHeight,
				height,
				y + bottom,
				context.canvas.height - top,
			)
		: 0;
	const overflow = paintCaption?.overflow;
	const dx = overflow?.left ?? 0;
	const dy = overflow?.top ?? 0;
	const layer =
		software || tinted || paintCaption
			? new OffscreenCanvas(
					width + extraX + padding + x + right + dx + (overflow?.right ?? 0),
					height + extraY + padding + y + bottom + dy + (overflow?.bottom ?? 0),
				)
			: null;
	try {
		const ctx = layer?.getContext('2d');
		if (layer && !ctx) return false;
		if (software && ctx) {
			// Preserve the panel dimensions. Rasterizing a smaller rounded
			// rectangle changes the curve subdivision in software Chromium.
			ctx.beginPath();
			ctx.roundRect(0, 0, width, height, radius);
			ctx.fill();
		}

		const gradients =
			software || !Number.isInteger(radius)
				? null
				: await getBackdropGradients();
		const applyClip = () =>
			maskCorners({
				paint,
				radius,
				mask: software ? layer : null,
				clip: {gradients, radial: usesRadialClip()},
				// Fractional layout padding is not scroll overflow and must not
				// extend the analytic mask beyond the panel.
				foreground: overflow && !extraX && !extraY ? null : (ctx ?? null),
				offsetX: x,
				offsetY: y,
				sampleEdges,
			});
		// Software reuses the foreground canvas as a temporary coverage mask.
		// Fractional borders need the same integer coverage rounding as
		// the border in applyClip, even along clipped blur edges.
		if (clipFarEdges && layer && (!border || border.scale === 1)) {
			// The blur already has partial alpha along the clipped edges.
			// Multiply by the rounded mask instead of replacing that alpha.
			paint.globalCompositeOperation = 'destination-in';
			paint.drawImage(layer, 0, 0);
			paint.globalCompositeOperation = 'source-over';
		} else if (software && !applyClip()) return false;
		if (software && ctx) ctx.clearRect(0, 0, width, height);
		if (ctx && (dx || dy)) ctx.translate(dx, dy);
		if ((tinted || paintCaption) && ctx && layer) {
			if (tinted) {
				// Rasterize the rounded CSS color as its own layer. Drawing an SVG
				// straight onto the blur changes rounding where both layers fade.
				// CSS paints the shadows, tint and border with a shared rounded clip.
				let foreground: string;
				if (border || shadow) {
					// Keep the CSS border integral until paint. Chromium truncates a
					// fractional CSS width before applying the element transform.
					const scale = border?.scale ?? 1;
					const box = document.createElement('div');
					Object.assign(box.style, {
						position: 'absolute',
						left: x + 'px',
						top: y + 'px',
						transformOrigin: '0 0',
						transform: scale === 1 ? 'none' : `scale(${scale})`,
						width: width / scale + 'px',
						height: height / scale + 'px',
						boxSizing: 'border-box',
						border: border?.css ?? 'none',
						borderRadius: radius / scale + 'px',
						backgroundColor: tint,
						boxShadow:
							shadow && scale !== 1
								? scalePixelLengths(shadow, 1 / scale)
								: (shadow ?? 'none'),
					});
					foreground = `<foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(box)}</foreignObject>`;
				} else {
					foreground = `<rect width="${width}" height="${height}" rx="${radius}" fill="${tint}"/>`;
				}

				const img = new Image();
				img.src =
					'data:image/svg+xml,' +
					encodeURIComponent(
						`<svg xmlns="http://www.w3.org/2000/svg" width="${width + padding + x + right}" height="${height + padding + y + bottom}">${foreground}</svg>`,
					);
				try {
					await img.decode();
				} catch {
					return false;
				}

				ctx.drawImage(img, 0, 0);
			}
		}

		// A rejected clip must still allow the regular text pass. Drawing a
		// caption marks the text as painted and may also paint overflow.
		if (!software) {
			if (ctx) ctx.globalCompositeOperation = 'destination-over';
			if (!applyClip()) return false;
			if (ctx) ctx.globalCompositeOperation = 'source-over';
		}

		// Chromium composites the glyphs and translucent tint together.
		// Painting glyphs over the finished blur rounds edge pixels twice.
		if (paintCaption && ctx) {
			ctx.save();
			ctx.translate(x - dx, y - dy);
			try {
				await paintCaption.draw(ctx);
			} finally {
				ctx.restore();
			}
		}

		if (!software && ctx) {
			ctx.globalCompositeOperation = 'destination-over';
			ctx.drawImage(paint.canvas, x, y);
		}

		context.save();
		try {
			context.resetTransform();
			// Software composites the tint after the clipped blur reaches its
			// destination. Accelerated Chromium blends both on the same layer.
			if (software || !layer) context.drawImage(paint.canvas, left, top);
			if (layer && (tinted || paintCaption))
				context.drawImage(layer, left - x - dx, top - y - dy);
		} finally {
			context.restore();
		}

		return true;
	} finally {
		if (layer) {
			layer.width = 0;
			layer.height = 0;
		}
	}
};
