import {
	usesRadialClip,
	getBackdropGradients,
	maxBackdropRadius,
} from './backdrop-gradients';
import {hasHardImageEdges} from './has-hard-image-edges';

export const canRoundBackdrop = (
	style: CSSStyleDeclaration,
	radius: number,
	scale: number,
) =>
	/^\d+(?:\.\d+)?px$/.test(style.borderRadius) &&
	Number.isInteger(radius) &&
	radius > 0 &&
	radius <= maxBackdropRadius &&
	style.backgroundImage === 'none' &&
	style.backgroundClip === 'border-box' &&
	(style.borderWidth === '0px' ||
		(style.borderStyle === 'solid' &&
			/^\d+px$/.test(style.borderWidth) &&
			Number.isInteger(parseFloat(style.borderWidth) * scale) &&
			/^rgba?\([\d., ]+\)$/.test(style.borderColor) &&
			style.borderImageSource === 'none')) &&
	style.boxShadow === 'none' &&
	style.maskImage === 'none' &&
	['', 'round', 'superellipse(1)'].includes(
		style.getPropertyValue('corner-shape'),
	) &&
	/^rgba?\([\d., ]+\)$/.test(style.backgroundColor);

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
	const {fround} = Math;
	const inverse = gradients?.[dx + dy - 1] ?? fround(1 / gradient);
	const inside = fround(0.5 + distance * inverse);
	// Chromium clears the inverse clip. Preserve both rounding steps.
	return 1 - fround(1 - inside);
};

export type BackdropCaption = {
	element: Element;
	draw: (context: OffscreenCanvasRenderingContext2D) => Promise<void> | void;
};

const maskCorners = ({
	paint,
	radius,
	mask,
	clip,
	foreground,
}: {
	paint: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
	radius: number;
	mask: OffscreenCanvas | null;
	clip: CornerClip;
	foreground: OffscreenCanvasRenderingContext2D | null;
}) => {
	const {width, height} = paint.canvas;
	const size = 2 * radius;

	const corners = new OffscreenCanvas(size, size);
	const atlas = corners.getContext('2d');
	if (!atlas) return false;
	const offsets = [0, radius];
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
		// the first pixel beyond the right and bottom tangents. Sample the
		// mirrored edge of the blur before masking the interior corner pixels.
		if (
			foreground &&
			!clip.radial &&
			!mask &&
			(foreground.canvas.width > width || foreground.canvas.height > height)
		) {
			const coverage = cornerCoverage(-1, radius - 1, radius, clip);
			const edge = (x: number, y: number, toX: number, toY: number) => {
				const start = 4 * (y * size + x);
				const pixel = foreground.createImageData(1, 1);
				const alpha = Math.round(255 * coverage);
				if (!alpha) return;
				for (let c = 0; c < 3; c++)
					pixel.data[c] =
						(Math.round(data[start + c] * coverage) * 255) / alpha;
				pixel.data[3] = alpha;
				foreground.putImageData(pixel, toX, toY);
			};

			if (foreground.canvas.width > width)
				edge(size - 1, radius, width, height - radius);
			if (foreground.canvas.height > height)
				edge(radius - 1, size - 1, radius - 1, height);
		}

		const {fround} = Math;
		for (let y = 0; y < size; y++)
			for (let x = 0; x < size; x++) {
				const offset = 4 * (y * size + x);
				const coverage = softwareMask
					? softwareMask[offset + 3] / 255
					: cornerCoverage(x, y, radius, clip);
				if (coverage >= 1) continue;
				if (data[offset + 3] !== 255) return false;
				const alpha = Math.round(255 * Math.max(0, coverage));
				data[offset + 3] = alpha;
				if (!alpha) continue;
				for (let channel = offset; channel < offset + 3; channel++) {
					// Software uses an integer multiplier from 1 to 256.
					const value = softwareMask
						? (data[channel] * (alpha + 1)) >> 8
						: Math.round(255 * fround(fround(data[channel] / 255) * coverage));
					data[channel] = (255 * value) / alpha;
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
	paint,
	context,
	left,
	top,
	radius,
	tint,
	border,
	paintCaption,
}: {
	paint: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
	context: OffscreenCanvasRenderingContext2D;
	left: number;
	top: number;
	radius: number;
	tint: string;
	border: string | null;
	paintCaption: BackdropCaption | null;
}) => {
	const {width, height} = paint.canvas;
	if (radius * 2 > Math.min(width, height)) return false;
	const software = hasHardImageEdges();
	const tinted = Boolean(border) || tint !== 'rgba(0, 0, 0, 0)';
	// Clip antialiasing can extend by one device pixel when layout
	// overflow makes the foreground larger than the panel.
	// Software Chromium clips thin border coverage at the right and bottom
	// edges. Leave a device pixel free in both the SVG and the paint surface.
	const padding = software && border ? 1 : 0;
	const extraX =
		paintCaption && !software && paintCaption.element.scrollWidth > width
			? 1
			: 0;
	const extraY =
		paintCaption && !software && paintCaption.element.scrollHeight > height
			? 1
			: 0;
	const layer =
		software || tinted || paintCaption
			? new OffscreenCanvas(width + extraX + padding, height + extraY + padding)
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

		const gradients = software ? null : await getBackdropGradients();
		if (
			!maskCorners({
				paint,
				radius,
				mask: software ? layer : null,
				clip: {gradients, radial: usesRadialClip()},
				foreground: ctx ?? null,
			})
		)
			return false;
		if ((tinted || paintCaption) && ctx && layer) {
			if (tinted) {
				ctx.clearRect(0, 0, width, height);
				// Rasterize the rounded CSS color as its own layer. Drawing an SVG
				// straight onto the blur changes rounding where both layers fade.
				// Let CSS paint the tint and border together so their antialiased
				// edges share a clip. Both colors are validated by canRoundBackdrop.
				const foreground = border
					? `<foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${width}px;height:${height}px;box-sizing:border-box;border:${border};border-radius:${radius}px;background-color:${tint}"></div></foreignObject>`
					: `<rect width="${width}" height="${height}" rx="${radius}" fill="${tint}"/>`;
				const img = new Image();
				img.src =
					'data:image/svg+xml,' +
					encodeURIComponent(
						`<svg xmlns="http://www.w3.org/2000/svg" width="${width + padding}" height="${height + padding}">${foreground}</svg>`,
					);
				try {
					await img.decode();
				} catch {
					return false;
				}

				ctx.drawImage(img, 0, 0);
			} else if (software) ctx.clearRect(0, 0, width, height);
			// Chromium composites the glyphs and translucent tint together.
			// Painting glyphs over the finished blur rounds edge pixels twice.
			if (paintCaption) await paintCaption.draw(ctx);
			if (!software) {
				ctx.globalCompositeOperation = 'destination-over';
				ctx.drawImage(paint.canvas, 0, 0);
			}
		}

		context.save();
		try {
			context.resetTransform();
			// Software composites the tint after the clipped blur reaches its
			// destination. Accelerated Chromium blends both on the same layer.
			if (software || !layer) context.drawImage(paint.canvas, left, top);
			if (layer && (tinted || paintCaption))
				context.drawImage(layer, left, top);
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
