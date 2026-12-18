import {hasHardImageEdges} from './has-hard-image-edges';
import {type BackdropCaption, drawRoundedBackdrop} from './round-backdrop';
let nextFilterId = 0;
const makeAxisBlur = ({
	ownerDocument,
	width,
	height,
	sigmaX,
	sigmaY,
}: {
	ownerDocument: Document;
	width: number;
	height: number;
	sigmaX: number;
	sigmaY: number;
}) => {
	const ns = 'http://www.w3.org/2000/svg';
	const svg = ownerDocument.createElementNS(ns, 'svg');
	svg.setAttribute('width', '0');
	svg.setAttribute('height', '0');
	svg.style.position = 'absolute';
	const filter = ownerDocument.createElementNS(ns, 'filter');
	do {
		filter.id = `remotion-backdrop-blur-${nextFilterId++}`;
	} while (ownerDocument.getElementById(filter.id));

	filter.setAttribute('filterUnits', 'userSpaceOnUse');
	filter.setAttribute('primitiveUnits', 'userSpaceOnUse');
	filter.setAttribute('color-interpolation-filters', 'sRGB');
	filter.setAttribute('x', '0');
	filter.setAttribute('y', '0');
	filter.setAttribute('width', String(width));
	filter.setAttribute('height', String(height));
	const blur = ownerDocument.createElementNS(ns, 'feGaussianBlur');
	blur.setAttribute('stdDeviation', `${sigmaX} ${sigmaY}`);
	filter.append(blur);
	svg.append(filter);
	ownerDocument.body.append(svg);

	return {filter: `url(#${filter.id})`, [Symbol.dispose]: () => svg.remove()};
};

const mirrorBackdrop = ({
	source,
	left,
	top,
	width,
	height,
	padding,
}: {
	source: OffscreenCanvas;
	left: number;
	top: number;
	width: number;
	height: number;
	padding: number;
}) => {
	const input = new OffscreenCanvas(width + 2 * padding, height + 2 * padding);
	const dispose = () => {
		input.width = 0;
		input.height = 0;
	};

	try {
		const ctx = input.getContext('2d');
		if (!ctx) {
			dispose();
			return null;
		}

		ctx.imageSmoothingEnabled = false;
		// The middle tile is the original border box. Its neighbors repeat that
		// box with alternate axes flipped, including at the corners.
		const rows = Math.ceil(padding / height);
		const columns = Math.ceil(padding / width);
		for (let row = -rows; row <= rows; row++) {
			for (let column = -columns; column <= columns; column++) {
				const flipX = column % 2 !== 0;
				const flipY = row % 2 !== 0;
				ctx.setTransform(
					flipX ? -1 : 1,
					0,
					0,
					flipY ? -1 : 1,
					padding + (column + Number(flipX)) * width,
					padding + (row + Number(flipY)) * height,
				);
				ctx.drawImage(source, left, top, width, height, 0, 0, width, height);
			}
		}

		return {input, [Symbol.dispose]: dispose};
	} catch (error) {
		dispose();
		throw error;
	}
};

// Above a four-pixel standard deviation Chromium's GPU blur works on
// a smaller image. Mirror tiling happens after reduction. Each intermediate
// stage keeps fractional bounds around zero, then the last stage rounds both
// edges out. Rounding just the width shifts the kernel on odd-sized panels.
const blurAxis = (length: number, sigma: number) => {
	// Software rendering blurs at the original resolution.
	if (hasHardImageEdges()) return {factor: 1, size: length, sigma};
	const factor = 2 ** Math.max(0, Math.ceil(Math.log2(sigma / 4)));
	const size = factor === 1 ? length : 2 * Math.ceil(length / (2 * factor));
	return {factor, size, sigma: Math.min(4, (sigma * size) / length)};
};

const reduceBackdrop = ({
	source,
	left,
	top,
	width,
	height,
	x,
	y,
}: {
	source: OffscreenCanvas;
	left: number;
	top: number;
	width: number;
	height: number;
	x: ReturnType<typeof blurAxis>;
	y: ReturnType<typeof blurAxis>;
}) => {
	let input = source;
	const release = () => {
		if (input !== source) {
			input.width = 0;
			input.height = 0;
		}
	};

	let logicalWidth = width;
	let logicalHeight = height;
	try {
		for (
			let divisor = 2;
			divisor <= Math.max(x.factor, y.factor);
			divisor *= 2
		) {
			const nextWidth = divisor >= x.factor ? x.size : width / divisor;
			const nextHeight = divisor >= y.factor ? y.size : height / divisor;
			const pixelsX =
				divisor >= x.factor ? x.size : 2 * Math.ceil(nextWidth / 2);
			const pixelsY =
				divisor >= y.factor ? y.size : 2 * Math.ceil(nextHeight / 2);
			const regionWidth = (pixelsX * logicalWidth) / nextWidth;
			const regionHeight = (pixelsY * logicalHeight) / nextHeight;
			const original = input === source;
			const inputWidth = original ? width : input.width;
			const inputHeight = original ? height : input.height;
			// Fractional intermediate bounds can extend slightly past the crop.
			using border =
				nextWidth !== pixelsX || nextHeight !== pixelsY
					? mirrorBackdrop({
							source: input,
							left: original ? left : 0,
							top: original ? top : 0,
							width: inputWidth,
							height: inputHeight,
							padding: 2,
						})
					: null;
			const step = new OffscreenCanvas(pixelsX, pixelsY);
			try {
				const ctx = step.getContext('2d');
				if (!ctx)
					throw new Error('Could not create the backdrop reduction context');
				const originX = border ? 2 : original ? left : 0;
				const originY = border ? 2 : original ? top : 0;
				ctx.drawImage(
					border?.input ?? input,
					originX + (inputWidth - regionWidth) / 2,
					originY + (inputHeight - regionHeight) / 2,
					regionWidth,
					regionHeight,
					0,
					0,
					pixelsX,
					pixelsY,
				);
			} catch (error) {
				step.width = 0;
				step.height = 0;
				throw error;
			}

			release();
			input = step;
			logicalWidth = nextWidth;
			logicalHeight = nextHeight;
		}

		return {input, [Symbol.dispose]: release};
	} catch (error) {
		release();
		throw error;
	}
};

export const getBackdropBlurPlan = ({
	filter,
	left,
	top,
	width,
	height,
	scale,
	source,
}: {
	filter: string;
	left: number;
	top: number;
	width: number;
	height: number;
	scale: number;
	source: {width: number; height: number};
}) => {
	const match = /^blur\(([\d.]+)px\)$/.exec(filter);
	if (!match) return null;
	const sigma = Number(match[1]) * scale;

	if (
		!(sigma > 0 && sigma <= 64 && width > 0 && height > 0) ||
		![left, top, width, height].every(Number.isInteger) ||
		left < 0 ||
		top < 0 ||
		left + width > source.width ||
		top + height > source.height
	)
		return null;
	const x = blurAxis(width, sigma);
	const y = blurAxis(height, sigma);
	const padding = Math.ceil(4 * Math.max(x.sigma, y.sigma));
	const maxWidth = Math.max(width + 4, x.size + 2 * padding);
	const maxHeight = Math.max(height + 4, y.size + 2 * padding);
	if (
		// Limit mirror tiles for very small panels with large blur radii.
		(2 * Math.ceil(padding / x.size) + 1) *
			(2 * Math.ceil(padding / y.size) + 1) >
			1024 ||
		maxWidth > 16384 ||
		maxHeight > 16384 ||
		maxWidth * maxHeight > 16 * 1024 ** 2
	)
		return null;
	return {x, y, padding};
};

type BackdropOptions = {
	context: OffscreenCanvasRenderingContext2D;
	ownerDocument: Document;
	filter: string;
	radius: number;
	tint: string;
	border: string | null;
	shadow: string | null;
	paintCaption: BackdropCaption | null;
	left: number;
	top: number;
	width: number;
	height: number;
	scale: number;
};

// Computed filter functions contain resolved numbers and angles. Reject the
// entire list if any operation needs neighboring pixels or an SVG resource.
export const isBackdropColorFilter = (filter: string) =>
	filter
		.split(' ')
		.every((part) =>
			/^(brightness|contrast|grayscale|hue-rotate|invert|saturate|sepia)\([^)]+\)$/.test(
				part,
			),
		);

// Canvas implements component transfers with an 8-bit lookup table.
// Chromium's backdrop compositor applies these as sRGB color matrices.
const makeColorFilter = (ownerDocument: Document, value: string) => {
	const ns = 'http://www.w3.org/2000/svg';
	const svg = ownerDocument.createElementNS(ns, 'svg');
	svg.setAttribute('width', '0');
	svg.setAttribute('height', '0');
	svg.style.position = 'absolute';
	const filter = value.replace(
		/(brightness|invert|contrast)\(([^)]+)\)/g,
		(_, name: string, amount: string) => {
			const n =
				name === 'invert' ? Math.min(Number(amount), 1) : Number(amount);
			const gain = name === 'invert' ? 1 - 2 * n : n;
			const bias = name === 'brightness' ? 0 : (1 - gain) / 2;
			const node = ownerDocument.createElementNS(ns, 'filter');
			do {
				node.id = 'remotion-backdrop-color-' + nextFilterId++;
			} while (ownerDocument.getElementById(node.id));

			node.setAttribute('color-interpolation-filters', 'sRGB');
			const matrix = ownerDocument.createElementNS(ns, 'feColorMatrix');
			matrix.setAttribute(
				'values',
				[
					`${gain} 0 0 0 ${bias}`,
					`0 ${gain} 0 0 ${bias}`,
					`0 0 ${gain} 0 ${bias}`,
					'0 0 0 1 0',
				].join(' '),
			);
			node.append(matrix);
			svg.append(node);
			return 'url(#' + node.id + ')';
		},
	);
	if (svg.childElementCount) ownerDocument.body.append(svg);
	return {filter, [Symbol.dispose]: () => svg.remove()};
};

export const drawBackdropColor = async ({
	context,
	ownerDocument,
	filter,
	left,
	top,
	width,
	height,
	radius,
	tint,
	border,
	shadow,
	paintCaption,
}: BackdropOptions) => {
	if (
		![left, top, width, height].every(Number.isInteger) ||
		width <= 0 ||
		height <= 0 ||
		left < 0 ||
		top < 0 ||
		left + width > context.canvas.width ||
		top + height > context.canvas.height ||
		width > 16384 ||
		height > 16384 ||
		width * height > 16 * 1024 ** 2
	)
		return false;

	using color = makeColorFilter(ownerDocument, filter);
	// SVG fragment references resolve against the canvas's document.
	const layer = ownerDocument.createElement('canvas');
	layer.width = width;
	layer.height = height;
	try {
		const paint = layer.getContext('2d');
		if (!paint || typeof paint.filter !== 'string') return false;
		paint.filter = color.filter;
		if (paint.filter === 'none') return false;
		paint.drawImage(
			context.canvas,
			left,
			top,
			width,
			height,
			0,
			0,
			width,
			height,
		);
		paint.filter = 'none';
		if (radius > 0)
			return await drawRoundedBackdrop({
				paint,
				sampleEdges: (points) => {
					const strip = ownerDocument.createElement('canvas');
					strip.width = points.length;
					strip.height = 1;
					const pixels = strip.getContext('2d');
					if (!pixels) return null;
					pixels.filter = color.filter;
					for (const [index, [x, y]] of points.entries()) {
						pixels.drawImage(
							context.canvas,
							left + x,
							top + y,
							1,
							1,
							index,
							0,
							1,
							1,
						);
					}

					return pixels.getImageData(0, 0, points.length, 1).data;
				},
				context,
				left,
				top,
				radius,
				tint,
				border,
				shadow,
				paintCaption,
			});
		context.save();
		try {
			context.resetTransform();
			context.drawImage(layer, left, top);
		} finally {
			context.restore();
		}

		return true;
	} finally {
		layer.width = 0;
		layer.height = 0;
	}
};

export const drawBackdropBlur = async ({
	radius,
	tint,
	border,
	shadow,
	paintCaption,
	context,
	ownerDocument,
	filter,
	left,
	top,
	width,
	height,
	scale,
}: BackdropOptions) => {
	if (typeof context.filter !== 'string') return false;
	const source = context.canvas;
	const plan = getBackdropBlurPlan({
		filter,
		left,
		top,
		width,
		height,
		scale,
		source,
	});
	if (!plan) return false;
	const {x, y, padding} = plan;
	using reduced = reduceBackdrop({source, left, top, width, height, x, y});
	using mirrored = mirrorBackdrop({
		source: reduced.input,
		left: reduced.input === source ? left : 0,
		top: reduced.input === source ? top : 0,
		width: x.size,
		height: y.size,
		padding,
	});
	if (!mirrored) return false;
	const {input} = mirrored;
	// Rounding the reduced dimensions can require different radii per axis.
	// Only a document-backed canvas can resolve the SVG filter reference.
	using axisBlur =
		x.sigma === y.sigma
			? null
			: makeAxisBlur({
					ownerDocument,
					width: input.width,
					height: input.height,
					sigmaX: x.sigma,
					sigmaY: y.sigma,
				});
	const backdrop = axisBlur
		? ownerDocument.createElement('canvas')
		: new OffscreenCanvas(input.width, input.height);
	try {
		if (axisBlur) {
			backdrop.width = input.width;
			backdrop.height = input.height;
		}

		const ctx = backdrop.getContext('2d');
		if (!ctx || typeof ctx.filter !== 'string') return false;
		ctx.filter = axisBlur?.filter ?? 'blur(' + x.sigma + 'px)';
		if (ctx.filter === 'none') return false;
		ctx.drawImage(input, 0, 0);
		if (radius > 0) {
			const layer = new OffscreenCanvas(width, height);
			try {
				const paint = layer.getContext('2d');
				if (!paint) return false;
				paint.drawImage(
					backdrop,
					padding,
					padding,
					x.size,
					y.size,
					0,
					0,
					width,
					height,
				);
				return await drawRoundedBackdrop({
					paint,
					sampleEdges: null,
					context,
					left,
					top,
					radius,
					tint,
					border,
					shadow,
					paintCaption,
				});
			} finally {
				layer.width = 0;
				layer.height = 0;
			}
		}

		context.save();
		try {
			context.resetTransform();
			context.drawImage(
				backdrop,
				padding,
				padding,
				x.size,
				y.size,
				left,
				top,
				width,
				height,
			);
		} finally {
			context.restore();
		}

		return true;
	} finally {
		backdrop.width = 0;
		backdrop.height = 0;
	}
};
