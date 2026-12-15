import {hasHardImageEdges} from './has-hard-image-edges';

export const canRoundBackdrop = (style: CSSStyleDeclaration, radius: number) =>
	!hasHardImageEdges() &&
	/^\d+(?:\.\d+)?px$/.test(style.borderRadius) &&
	Number.isInteger(radius) &&
	radius > 0 &&
	radius <= 128 &&
	style.backgroundImage === 'none' &&
	style.backgroundClip === 'border-box' &&
	style.borderWidth === '0px' &&
	style.boxShadow === 'none' &&
	style.maskImage === 'none' &&
	['', 'round', 'superellipse(1)'].includes(
		style.getPropertyValue('corner-shape'),
	) &&
	/^rgba?\([\d., ]+\)$/.test(style.backgroundColor);

// The compositor modulates the premultiplied blur before blending the tint.
// Copy just the corner squares to a single small readback surface.
export const roundBackdrop = async (
	paint: OffscreenCanvasRenderingContext2D,
	radius: number,
	tint: string,
) => {
	const {width, height} = paint.canvas;
	const size = 2 * radius;
	if (size > width || size > height) return false;
	const corners = new OffscreenCanvas(size, size);
	const atlas = corners.getContext('2d', {willReadFrequently: true});
	if (!atlas) return false;
	const offsets = [0, radius];
	try {
		for (const x of offsets)
			for (const y of offsets) {
				atlas.drawImage(
					paint.canvas,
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

		let image: ImageData;
		try {
			image = atlas.getImageData(0, 0, size, size);
		} catch (error) {
			if (error instanceof DOMException && error.name === 'SecurityError')
				return false;
			throw error;
		}

		const {data} = image;
		const {fround} = Math;
		for (let y = 0; y < size; y++)
			for (let x = 0; x < size; x++) {
				const dx = Math.abs(radius - x - 0.5);
				const dy = Math.abs(radius - y - 0.5);
				// Approximate the coverage of a pixel crossing the circle by
				// dividing its implicit equation by the screen-space gradient.
				const distance = radius * radius - dx * dx - dy * dy;
				const gradient = 2 * (dx + dy);
				const coverage = fround(0.5 + fround(distance * fround(1 / gradient)));
				if (coverage >= 1) continue;
				const offset = 4 * (y * size + x);
				if (data[offset + 3] !== 255) return false;
				const alpha = Math.round(255 * Math.max(0, coverage));
				data[offset + 3] = alpha;
				if (!alpha) continue;
				for (let channel = offset; channel < offset + 3; channel++) {
					const value = Math.round(
						255 * fround(fround(data[channel] / 255) * coverage),
					);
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

		if (tint === 'rgba(0, 0, 0, 0)') return true;
		// Rasterize the rounded CSS color as its own layer. Drawing an SVG
		// straight onto the blur changes rounding where both layers fade.
		const img = new Image();
		img.src =
			'data:image/svg+xml,' +
			encodeURIComponent(
				`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" rx="${radius}" fill="${tint}"/></svg>`,
			);
		try {
			await img.decode();
		} catch {
			return false;
		}

		const layer = new OffscreenCanvas(width, height);
		try {
			const ctx = layer.getContext('2d');
			if (!ctx) return false;
			ctx.drawImage(img, 0, 0);
			paint.drawImage(layer, 0, 0);
		} finally {
			layer.width = 0;
			layer.height = 0;
		}

		return true;
	} finally {
		corners.width = 0;
		corners.height = 0;
	}
};
