import type {InternalState} from '../internal-state';
import {maxBackdropRadius} from './backdrop-gradients';
import {getShadowOutsets} from './draw-box-shadow';
import {
	hasHardImageEdges,
	supportsProjectedGroups,
} from './has-hard-image-edges';
import {type BackdropCaption, drawRoundedBackdrop} from './round-backdrop';
import {transformIn3d, WebGLUnavailableError} from './transform-in-3d';
import {transformDOMRect} from './transform-rect-with-matrix';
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
	clipFarEdges,
	source,
	left,
	top,
	width,
	height,
	padding,
}: {
	source: OffscreenCanvas | HTMLCanvasElement;
	left: number;
	top: number;
	width: number;
	height: number;
	padding: number;
	clipFarEdges: boolean;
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
		for (let row = -rows; row <= (clipFarEdges ? 0 : rows); row++) {
			for (
				let column = -columns;
				column <= (clipFarEdges ? 0 : columns);
				column++
			) {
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
	color,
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
	color: {ownerDocument: Document; filter: string} | null;
	x: ReturnType<typeof blurAxis>;
	y: ReturnType<typeof blurAxis>;
}) => {
	let input: OffscreenCanvas | HTMLCanvasElement = source;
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
			const original: boolean = input === source;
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
							clipFarEdges: false,
						})
					: null;
			const step: HTMLCanvasElement | OffscreenCanvas =
				original && color
					? color.ownerDocument.createElement('canvas')
					: new OffscreenCanvas(pixelsX, pixelsY);
			if (original && color) {
				step.width = pixelsX;
				step.height = pixelsY;
			}

			try {
				const ctx = step.getContext('2d');
				if (!ctx)
					throw new Error('Could not create the backdrop reduction context');
				if (original && color) ctx.filter = color.filter;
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
	enlarged: boolean | null;
	roundedBox: DOMRect | null;
	plane: InternalState['projectedBackdrop'];
	colorState: InternalState | null;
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

// A column-major transform on premultiplied RGBA. The final column
// multiplies the bias by alpha before adding it to the color channels.
const getBackdropMatrix = (value: string) => {
	const match =
		/^(brightness|contrast|saturate|invert|opacity)\(([^)]+)\)$/.exec(value);
	if (!match) return null;
	const amount = Math.fround(Number(match[2]));
	if (!Number.isFinite(amount)) return null;
	if (match[1] === 'opacity') {
		// The SVG matrix stores the RGB bias in the last column and
		// the independent alpha multiplier in its bottom-right entry.
		return new Float32Array([
			1,
			0,
			0,
			0,
			0,
			1,
			0,
			0,
			0,
			0,
			1,
			0,
			0,
			0,
			0,
			Math.min(1, amount),
		]);
	}

	if (match[1] === 'saturate') {
		// Chromium derives the final coefficient from the first two so each row sums to one.
		const f = Math.fround;
		const red = f(f(0.213) + f(f(0.787) * amount));
		const otherRed = f(f(0.213) - f(f(0.213) * amount));
		const green = f(f(0.715) + f(f(0.285) * amount));
		const otherGreen = f(f(0.715) - f(f(0.715) * amount));
		// prettier-ignore
		return new Float32Array([
			red, otherRed, otherRed, 0,
			otherGreen, green, otherGreen, 0,
			1 - f(red + otherGreen), 1 - f(otherRed + green), 1 - f(otherRed + otherGreen), 0,
			0, 0, 0, 1,
		]);
	}

	const gain = match[1] === 'invert' ? 1 - 2 * Math.min(amount, 1) : amount;
	const bias = match[1] === 'brightness' ? 0 : (1 - gain) / 2;
	// prettier-ignore
	return new Float32Array([
		gain, 0, 0, 0,
		0, gain, 0, 0,
		0, 0, gain, 0,
		bias, bias, bias, 1,
	]);
};

// Canvas implements component transfers with an 8-bit lookup table.
// Chromium's backdrop compositor applies these as sRGB color matrices.
export const makeColorFilter = (ownerDocument: Document, value: string) => {
	const ns = 'http://www.w3.org/2000/svg';
	const svg = ownerDocument.createElementNS(ns, 'svg');
	svg.setAttribute('width', '0');
	svg.setAttribute('height', '0');
	svg.style.position = 'absolute';
	const filter = value.replace(
		/(brightness|invert|contrast|saturate|opacity)\(([^)]+)\)/g,
		(operation) => {
			const m = getBackdropMatrix(operation);
			if (!m) return operation;
			const node = ownerDocument.createElementNS(ns, 'filter');
			do {
				node.id = 'remotion-backdrop-color-' + nextFilterId++;
			} while (ownerDocument.getElementById(node.id));

			node.setAttribute('color-interpolation-filters', 'sRGB');
			const matrix = ownerDocument.createElementNS(ns, 'feColorMatrix');
			// SVG uses straight RGBA with a separate bias. Pass the numbers
			// directly because parsing decimal attributes can lose precision.
			// prettier-ignore
			const values = [
				m[0], m[4], m[8], 0, m[12],
				m[1], m[5], m[9], 0, m[13],
				m[2], m[6], m[10], 0, m[14],
				0, 0, 0, m[15], 0,
			];
			for (const coefficient of values) {
				const number = svg.createSVGNumber();
				number.value = coefficient;
				matrix.values.baseVal.appendItem(number);
			}

			node.append(matrix);
			svg.append(node);
			return 'url(#' + node.id + ')';
		},
	);
	if (svg.childElementCount) ownerDocument.body.append(svg);
	return {filter, [Symbol.dispose]: () => svg.remove()};
};

const sampleFadingPanel = (
	plane: NonNullable<BackdropOptions['plane']>,
	target: OffscreenCanvas,
) => {
	const inverse = plane.matrix.inverse();
	if (!Number.isFinite(inverse.a)) return null;
	const canvas = new OffscreenCanvas(target.width, target.height);
	const ctx = canvas.getContext('2d');
	if (!ctx) return null;
	ctx.translate(-plane.rect.x, -plane.rect.y);
	ctx.transform(
		inverse.a,
		inverse.b,
		inverse.c,
		inverse.d,
		inverse.e,
		inverse.f,
	);
	ctx.drawImage(plane.canvas, plane.parent.x, plane.parent.y);
	return {
		canvas,
		[Symbol.dispose]: () => {
			canvas.width = 0;
			canvas.height = 0;
		},
	};
};

const projectBackdrop = (
	plane: BackdropOptions['plane'],
	state: InternalState | null,
	source: OffscreenCanvas,
	scale: number,
) => {
	if (!plane || !state) return source;
	// The CSS plane lies at z=0. Invert its screen projection, dropping depth
	// first so that a rotation about X or Y does not shrink the input twice.
	const m = plane.matrix;
	const inverse = new DOMMatrix([
		m.m11,
		m.m12,
		0,
		m.m14,
		m.m21,
		m.m22,
		0,
		m.m24,
		0,
		0,
		1,
		0,
		m.m41,
		m.m42,
		0,
		m.m44,
	]).inverse();
	if (!Number.isFinite(inverse.m11)) return null;
	try {
		return transformIn3d({
			matrix: inverse,
			sourceCanvas: plane.canvas,
			sourceRect: plane.parent,
			adjustment: null,
			requireTexture: true,
			internalState: state,
			scale,
			destRect: new DOMRect(
				plane.rect.x * scale,
				plane.rect.y * scale,
				source.width,
				source.height,
			),
		});
	} catch (error) {
		if (error instanceof WebGLUnavailableError) return null;
		throw error;
	}
};

export const drawBackdropColor = async ({
	plane,
	colorState,
	scale,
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

	const source = projectBackdrop(plane, colorState, context.canvas, scale);
	if (!source) return false;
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
		paint.drawImage(source, left, top, width, height, 0, 0, width, height);
		paint.filter = 'none';
		if (radius > 0)
			return await drawRoundedBackdrop({
				clipFarEdges: null,
				borderScale: 1,
				paint,
				sampleEdges: (points) => {
					const strip = ownerDocument.createElement('canvas');
					strip.width = points.length;
					strip.height = 1;
					const pixels = strip.getContext('2d');
					if (!pixels) return null;
					pixels.filter = color.filter;
					for (const [index, [x, y]] of points.entries()) {
						pixels.drawImage(source, left + x, top + y, 1, 1, index, 0, 1, 1);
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

// Keep native capture eligibility separate from DOM-only filter chains.
const splitBackdropBlur = (filter: string) => {
	if (!filter.includes(' ')) return {before: '', blur: filter, after: ''};
	const parts = filter.split(' ');
	const index = parts.findIndex((part) => part.startsWith('blur('));
	if (index < 0) return null;
	const before = parts.slice(0, index).join(' ');
	const after = parts.slice(index + 1).join(' ');
	if (
		(before && !isBackdropColorFilter(before)) ||
		(after && !isBackdropColorFilter(after))
	)
		return null;
	return {before, after, blur: parts[index]};
};

const paintBackdropBlur = async (
	options: BackdropOptions,
	replaceSample: boolean,
	borderScale = 1,
	borderBox: {width: number; height: number} | undefined = undefined,
) => {
	const {
		enlarged,
		roundedBox,
		colorState,
		radius,
		tint,
		border,
		shadow,
		paintCaption,
		plane,
		context,
		ownerDocument,
		filter,
		left,
		top,
		width,
		height,
		scale,
	} = options;
	if (typeof context.filter !== 'string') return false;

	const chain = colorState
		? splitBackdropBlur(filter)
		: {before: '', blur: filter, after: ''};
	if (!chain) return false;
	const plan = getBackdropBlurPlan({
		filter: chain.blur,
		left,
		top,
		width,
		height,
		scale,
		source: context.canvas,
	});
	if (!plan) return false;
	// An untransformed mask paints into an empty layer. Read the backdrop
	// directly from the parent without a WebGL projection or another texture.
	const parent = plane && plane.matrix.isIdentity && scale === 1 ? plane : null;
	// A flat fading panel only needs the inverse affine transform. Keep
	// its sample local to the cutout without uploading a full WebGL texture.
	using projected =
		!parent && plane?.fading && plane.matrix.is2D && scale === 1
			? sampleFadingPanel(plane, context.canvas)
			: null;
	const source = parent
		? parent.canvas
		: (projected?.canvas ??
			projectBackdrop(plane, colorState, context.canvas, scale));
	const sourceLeft = parent ? left + parent.rect.x - parent.parent.x : left;
	const sourceTop = parent ? top + parent.rect.y - parent.parent.y : top;
	if (!source) return false;
	const {x, y, padding} = plan;
	// Apply leading color operations before the first downsampling step.
	using before = chain.before
		? makeColorFilter(ownerDocument, chain.before)
		: null;
	const reduceColor = x.factor > 1 || y.factor > 1;
	using reduced = reduceBackdrop({
		source,
		left: sourceLeft,
		top: sourceTop,
		width,
		height,
		x,
		y,
		color:
			reduceColor && before ? {ownerDocument, filter: before.filter} : null,
	});
	// Before Chrome 161 the software compositor samples transparent
	// render-pass padding at the right and bottom of enlarged layers.
	const clipFarEdges =
		enlarged === true &&
		!supportsProjectedGroups(
			ownerDocument.defaultView?.navigator.userAgent ?? navigator.userAgent,
		);
	using mirrored = mirrorBackdrop({
		clipFarEdges,
		source: reduced.input,
		left: reduced.input === source ? sourceLeft : 0,
		top: reduced.input === source ? sourceTop : 0,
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
	// Fuse the final color operation with upsampling to avoid rounding
	// the interpolated channels to eight bits before filtering.
	const adjustment =
		reduceColor && colorState && chain.after
			? getBackdropMatrix(chain.after)
			: null;
	using after = chain.after
		? makeColorFilter(ownerDocument, chain.after)
		: null;
	const useDocument = axisBlur || (!reduceColor && before) || after;
	const backdrop = useDocument
		? ownerDocument.createElement('canvas')
		: new OffscreenCanvas(input.width, input.height);
	try {
		if (useDocument) {
			backdrop.width = input.width;
			backdrop.height = input.height;
		}

		const ctx = backdrop.getContext('2d');
		if (!ctx || typeof ctx.filter !== 'string') return false;
		ctx.filter = [
			reduceColor ? null : before?.filter,
			axisBlur?.filter ?? 'blur(' + x.sigma + 'px)',
			adjustment ? null : after?.filter,
		]
			.filter(Boolean)
			.join(' ');
		if (ctx.filter === 'none') return false;
		ctx.drawImage(input, 0, 0);
		let resized: OffscreenCanvas | null = null;
		if (adjustment && colorState && after) {
			try {
				resized = transformIn3d({
					requireTexture: false,
					sourceCanvas: backdrop,
					sourceRect: new DOMRect(
						-padding,
						-padding,
						backdrop.width,
						backdrop.height,
					),
					destRect: new DOMRect(0, 0, width, height),
					scale: 1,
					matrix: new DOMMatrix().scale(width / x.size, height / y.size),
					adjustment,
					internalState: colorState,
				});
			} catch (error) {
				if (!(error instanceof WebGLUnavailableError)) throw error;
				// Keep both effects when WebGL is unavailable.
				ctx.clearRect(0, 0, backdrop.width, backdrop.height);
				ctx.filter += ' ' + after.filter;
				ctx.drawImage(input, 0, 0);
			}
		}

		if (radius > 0) {
			// Clip the blur input without moving the rounded corners of the original panel.
			const box = roundedBox ?? new DOMRect(left, top, width, height);
			if (
				roundedBox &&
				(![box.left, box.top, box.width, box.height].every(Number.isInteger) ||
					box.width + 4 > 16384 ||
					box.height + 4 > 16384 ||
					(box.width + 4) * (box.height + 4) > 16 * 1024 ** 2)
			)
				return false;
			const layer = new OffscreenCanvas(box.width, box.height);
			try {
				const paint = layer.getContext('2d');
				if (!paint) return false;
				const dx = left - box.left;
				const dy = top - box.top;
				if (resized) paint.drawImage(resized, dx, dy);
				else
					paint.drawImage(
						backdrop,
						padding,
						padding,
						x.size,
						y.size,
						dx,
						dy,
						width,
						height,
					);
				if (replaceSample)
					context.clearRect(0, 0, context.canvas.width, context.canvas.height);
				return await drawRoundedBackdrop({
					paint,
					sampleEdges: null,
					clipFarEdges,
					context,
					left: box.left,
					top: box.top,
					radius,
					tint,
					border,
					shadow,
					paintCaption,
					borderScale,
					borderBox,
				});
			} finally {
				layer.width = 0;
				layer.height = 0;
			}
		}

		context.save();
		try {
			context.resetTransform();
			if (resized) context.drawImage(resized, left, top);
			else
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

export const drawBackdropBlur = (options: BackdropOptions) =>
	paintBackdropBlur(options, false);

// Keep rounded edges, tint and border on the same raster. Enlarged shadows
// still need their own outsets and shrinking panels use the original clip.
export const paintsRotatedCorners = (
	matrix: DOMMatrix,
	radius: number,
	colorFilter: boolean,
	hasShadow: boolean,
) => {
	if (colorFilter || !(radius > 0)) return false;
	const factor = Math.hypot(matrix.a, matrix.b);
	if (Math.abs(factor - 1) < 1e-6) return true;
	return !hasShadow && factor > 1 && radius * factor <= maxBackdropRadius;
};

// Sample in panel coordinates so blur mirrors the panel edges, not the
// axis-aligned bounds of the rotated rectangle.
export const drawRotatedBackdrop = async (
	options: BackdropOptions & {localCorners: boolean},
	matrix: DOMMatrix,
	parent: DOMRect,
	colorFilter: boolean,
) => {
	const {localCorners} = options;
	const {context, width, height, scale, left, top, radius} = options;
	if (
		!Number.isInteger(width) ||
		!Number.isInteger(height) ||
		width <= 0 ||
		height <= 0 ||
		width > 16384 ||
		height > 16384 ||
		width * height > 16 * 1024 ** 2
	)
		return false;
	const panel = new DOMMatrix()
		.translate(-parent.x * scale, -parent.y * scale)
		.scale(scale)
		.multiply(matrix)
		.translate(parent.x + left / scale, parent.y + top / scale)
		.scale(1 / scale);
	// Quarter turns keep the panel axis aligned. Use device-space corner
	// coverage rather than clipping an already resampled blur a second time.
	const factor = Math.hypot(panel.a, panel.b);
	const localText =
		localCorners && options.paintCaption && !options.paintCaption.overflow;

	if (
		(!localCorners ||
			(factor > 1 + 1e-6 && !localText && hasHardImageEdges())) &&
		(radius > 0 || factor > 1) &&
		(panel.a === 0 || panel.b === 0)
	) {
		const box = transformDOMRect({
			rect: new DOMRect(0, 0, width, height),
			matrix: panel,
		});
		const deviceRadius = radius * factor;
		if (
			deviceRadius >= 0 &&
			deviceRadius <= maxBackdropRadius &&
			[deviceRadius, box.x, box.y, box.width, box.height].every(
				Number.isInteger,
			)
		) {
			const draw = colorFilter
				? drawBackdropColor
				: (device: BackdropOptions) => paintBackdropBlur(device, false, factor);
			if (
				await draw({
					...options,
					left: box.x,
					top: box.y,
					width: box.width,
					height: box.height,
					scale: scale * factor,
					enlarged: factor > 1,
					radius: deviceRadius,
					paintCaption: null,
					tint: localCorners ? options.tint : 'rgba(0, 0, 0, 0)',
				})
			)
				return true;
		}
	}

	const clipPanel = () => {
		const clip = new Path2D();
		if (radius > 0) clip.roundRect(0, 0, width, height, radius);
		else clip.rect(0, 0, width, height);
		context.clip(clip);
	};

	// Color filters are pointwise. Clip the filtered screen pixels instead of
	// interpolating them twice on the way into and out of panel coordinates.
	if (colorFilter) {
		const corners = [
			[0, 0],
			[width, 0],
			[width, height],
			[0, height],
		].map(([px, py]) => panel.transformPoint({x: px, y: py}));
		const xs = corners.map((point) => point.x);
		const ys = corners.map((point) => point.y);
		const x = Math.max(0, Math.floor(Math.min(...xs)));
		const y = Math.max(0, Math.floor(Math.min(...ys)));
		const right = Math.min(context.canvas.width, Math.ceil(Math.max(...xs)));
		const bottom = Math.min(context.canvas.height, Math.ceil(Math.max(...ys)));
		if (right <= x || bottom <= y) return true;
		context.save();
		try {
			context.setTransform(panel);
			clipPanel();
			return await drawBackdropColor({
				...options,
				radius: 0,
				left: x,
				top: y,
				width: right - x,
				height: bottom - y,
			});
		} finally {
			context.restore();
		}
	}

	// Preserve screen resolution through both halves of the round trip.
	// Ignore rounding of unit rotations serialized by CSSOM.
	const zoom = factor > 1 + 1e-6 ? factor : 1;
	// A zoomed CSS border can cover part of the last texel. Capture that
	// texel without resizing the CSS box to the rounded texture dimensions.
	const borderBox =
		localCorners && options.border && zoom > 1 ? {width, height} : undefined;
	const rasterWidth = borderBox
		? Math.ceil(width * zoom)
		: Math.round(width * zoom);
	const rasterHeight = borderBox
		? Math.ceil(height * zoom)
		: Math.round(height * zoom);
	if (
		rasterWidth > 16384 ||
		rasterHeight > 16384 ||
		rasterWidth * rasterHeight > 16 * 1024 ** 2
	)
		return false;
	// Shadow pixels need room outside the sample, but must never become
	// part of the region mirrored by the blur.
	const pad =
		localCorners && options.shadow
			? getShadowOutsets(options.shadow, 'backdrop')
			: null;
	// Let bilinear samples just beyond a tilted panel see transparency while
	// keeping the destination quad at its original size.
	const gutter =
		!hasHardImageEdges() &&
		!pad &&
		localCorners &&
		panel.a !== 0 &&
		panel.b !== 0 &&
		rasterWidth + 2 <= 16384 &&
		rasterHeight + 2 <= 16384 &&
		(rasterWidth + 2) * (rasterHeight + 2) <= 16 * 1024 ** 2
			? 1
			: 0;
	const padX = pad?.x ?? gutter;
	const padY = pad?.y ?? gutter;
	const surfaceWidth = rasterWidth + padX + (pad?.right ?? gutter);
	const surfaceHeight = rasterHeight + padY + (pad?.bottom ?? gutter);

	if (pad && (surfaceWidth > 4096 || surfaceHeight > 4096)) return false;
	const layer = new OffscreenCanvas(surfaceWidth, surfaceHeight);
	try {
		const ctx = layer.getContext('2d');
		if (!ctx) return false;
		// Texture dimensions are integral, but borders and glyphs use the
		// original zoom. Preserve that scale in both directions.
		const drawWidth = localText || borderBox ? rasterWidth / zoom : width;
		const drawHeight = localText || borderBox ? rasterHeight / zoom : height;
		const toPanel = panel
			.scale(drawWidth / rasterWidth, drawHeight / rasterHeight)
			.inverse();
		ctx.setTransform(
			pad || gutter
				? new DOMMatrix().translate(padX, padY).multiply(toPanel)
				: toPanel,
		);
		ctx.drawImage(context.canvas, 0, 0);
		ctx.resetTransform();
		if (!localCorners) ctx.globalCompositeOperation = 'copy';
		const box = options.roundedBox;
		if (
			!(await paintBackdropBlur(
				{
					...options,
					radius: localCorners
						? Math.min(radius * zoom, rasterWidth / 2, rasterHeight / 2)
						: 0,
					context: ctx,
					left: padX,
					top: padY,
					width: rasterWidth,
					height: rasterHeight,
					roundedBox:
						localCorners && box
							? new DOMRect(
									box.x - left + padX,
									box.y - top + padY,
									box.width,
									box.height,
								)
							: null,
					scale: scale * zoom,
					enlarged: zoom > 1,
				},
				localCorners,
				zoom,
				borderBox,
			))
		)
			return false;
		context.save();
		try {
			context.setTransform(panel);
			if (radius > 0 && !localCorners) clipPanel();
			if (gutter)
				context.drawImage(
					layer,
					padX,
					padY,
					rasterWidth,
					rasterHeight,
					0,
					0,
					drawWidth,
					drawHeight,
				);
			else if (pad) context.drawImage(layer, -padX, -padY);
			else context.drawImage(layer, 0, 0, drawWidth, drawHeight);
		} finally {
			context.restore();
		}

		return true;
	} finally {
		layer.width = 0;
		layer.height = 0;
	}
};
