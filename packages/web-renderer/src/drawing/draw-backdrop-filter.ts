import type {InternalState} from '../internal-state';
import {scalePixelLengths} from './background-image-rect';
import type {BackdropFilter, BlurStage} from './filter-list';
import {
	hasHardImageEdges,
	supportsProjectedGroups,
} from './has-hard-image-edges';
import type {BackdropInput} from './render-pass';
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
	sigma: deviation,
	left,
	top,
	width,
	height,
	scale,
	source,
}: {
	sigma: number;
	left: number;
	top: number;
	width: number;
	height: number;
	scale: number;
	source: {width: number; height: number};
}) => {
	const sigma = deviation * scale;
	if (
		!(sigma > 0 && Number.isFinite(sigma) && width > 0 && height > 0) ||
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
	plane: BackdropInput | null;
	colorState: InternalState | null;
	context: OffscreenCanvasRenderingContext2D;
	ownerDocument: Document;
	filter: BackdropFilter;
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

// The last column stores the RGB bias and the opacity multiplier. WebGL
// applies both to premultiplied pixels, SVG uses straight RGBA.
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

// The layer's raster scale determines the mapping to the parent. A child can
// have its own zoom or transform that changes the filter radius independently.
type FilterSample = {canvas: OffscreenCanvas; x: number; y: number};

type BackdropSample = FilterSample & {
	[Symbol.dispose]: () => void;
};

const getBackdropSource = (
	plane: BackdropInput | null,
	state: InternalState | null,
	target: OffscreenCanvas,
): BackdropSample | null => {
	if (!plane || !state)
		return {canvas: target, x: 0, y: 0, [Symbol.dispose]: () => {}};

	const {scale} = plane.target;
	const {projection} = plane;
	if (
		plane.owner &&
		(plane.origin || (projection.isIdentity && scale === plane.source.scale))
	) {
		const parent = getBackdropSource(plane.outer, state, plane.source.canvas);
		if (!parent) return null;
		parent.x +=
			plane.origin?.x ?? (plane.target.rect.x - plane.source.rect.x) * scale;
		parent.y +=
			plane.origin?.y ?? (plane.target.rect.y - plane.source.rect.y) * scale;
		return parent;
	}

	using outer = plane.outer
		? getBackdropSource(plane.outer, state, plane.source.canvas)
		: null;
	if (plane.outer && !outer) return null;
	const source = outer?.canvas ?? plane.source.canvas;
	const inverse = projection.inverse();
	if (!Number.isFinite(inverse.m11)) return null;
	let projected: OffscreenCanvas | null = null;
	if (!inverse.is2D || scale !== plane.source.scale) {
		try {
			projected = transformIn3d({
				matrix: inverse,
				sourceCanvas: source,
				sourceRect: plane.source.rect,
				adjustment: null,
				requireTexture: true,
				internalState: state,
				scale,
				destRect: new DOMRect(
					plane.target.rect.x * scale,
					plane.target.rect.y * scale,
					target.width,
					target.height,
				),
			});
		} catch (error) {
			if (error instanceof WebGLUnavailableError) return null;
			throw error;
		}

		if (plane.owner) {
			return {canvas: projected, x: 0, y: 0, [Symbol.dispose]: () => {}};
		}
	}

	const canvas = new OffscreenCanvas(target.width, target.height);
	const ctx = canvas.getContext('2d');
	if (!ctx) return null;
	if (projected) {
		ctx.drawImage(projected, 0, 0);
	} else {
		ctx.translate(-plane.target.rect.x * scale, -plane.target.rect.y * scale);
		ctx.transform(
			inverse.a,
			inverse.b,
			inverse.c,
			inverse.d,
			inverse.e * scale,
			inverse.f * scale,
		);
		ctx.drawImage(
			source,
			plane.source.rect.x * scale,
			plane.source.rect.y * scale,
		);
		ctx.resetTransform();
	}

	// Only the temporary sample includes the previous local paint. Seeding the
	// render target itself would also change how its children blend.
	if (!plane.owner) ctx.drawImage(target, 0, 0);
	return {
		canvas,
		x: 0,
		y: 0,
		[Symbol.dispose]: () => {
			canvas.width = 0;
			canvas.height = 0;
		},
	};
};

const paintCanvasStage = async (
	{
		context,
		ownerDocument,
		left,
		top,
		width,
		height,
		radius,
		tint,
		border,
		shadow,
		paintCaption,
		scale,
	}: BackdropOptions,
	stage: {type: 'color' | 'shadow'; value: string},
	source: FilterSample,
) => {
	using color = makeColorFilter(
		ownerDocument,
		scalePixelLengths(stage.value, scale),
	);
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
			source.canvas,
			source.x,
			source.y,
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
				clipFarEdges: null,
				paint,
				// Point samples cannot represent a shadow's neighborhood.
				sampleEdges:
					stage.type === 'shadow'
						? null
						: (points) => {
								const strip = ownerDocument.createElement('canvas');
								strip.width = points.length;
								strip.height = 1;
								const pixels = strip.getContext('2d');
								if (!pixels) return null;
								pixels.filter = color.filter;
								for (const [index, [x, y]] of points.entries()) {
									pixels.drawImage(
										source.canvas,
										source.x + x,
										source.y + y,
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

const paintBlurStage = async (
	options: BackdropOptions,
	chain: BlurStage,
	plan: NonNullable<ReturnType<typeof getBackdropBlurPlan>>,
	sample: FilterSample,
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
		context,
		ownerDocument,
		left,
		top,
		width,
		height,
	} = options;
	const {canvas: source, x: sourceLeft, y: sourceTop} = sample;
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

export const drawBackdropFilter = async (options: BackdropOptions) => {
	const {filter, context, plane, colorState, left, top, width, height, scale} =
		options;
	if (
		![left, top, width, height].every(Number.isInteger) ||
		width <= 0 ||
		height <= 0 ||
		width > 16384 ||
		height > 16384 ||
		width * height > 16 * 1024 ** 2
	)
		return false;

	if (plane?.deviceFilter) {
		context.save();
		try {
			context.resetTransform();
			context.beginPath();
			context.roundRect(left, top, width, height, options.radius);
			context.fillStyle = 'white';
			context.fill();
		} finally {
			context.restore();
		}

		return true;
	}

	if (typeof context.filter !== 'string') return false;
	// Validate the whole chain before allocating its intermediate surface.
	const stages: ((
		target: BackdropOptions,
		source: FilterSample,
	) => Promise<boolean>)[] = [];
	for (const stage of filter.type === 'color' ? [filter] : filter.stages) {
		if (stage.type !== 'blur') {
			stages.push((target, source) => paintCanvasStage(target, stage, source));
			continue;
		}

		const plan = getBackdropBlurPlan({
			sigma: stage.sigma,
			left,
			top,
			width,
			height,
			scale,
			source: context.canvas,
		});
		if (!plan) return false;
		stages.push((target, source) =>
			paintBlurStage(target, stage, plan, source),
		);
	}

	using sample = getBackdropSource(plane, colorState, context.canvas);
	if (!sample) return false;
	// Each stage reads its input before writing. Share one intermediate
	// surface and apply rounded coverage and decorations only at the end.
	const buffer = stages.length > 1 ? new OffscreenCanvas(width, height) : null;
	try {
		const scratch = buffer?.getContext('2d');
		if (buffer && !scratch) return false;
		if (scratch) scratch.globalCompositeOperation = 'copy';
		let source = {canvas: sample.canvas, x: left + sample.x, y: top + sample.y};
		for (const [index, paint] of stages.entries()) {
			const output =
				scratch && index < stages.length - 1
					? {...options, context: scratch, radius: 0, left: 0, top: 0}
					: options;
			if (!(await paint(output, source))) return false;
			if (buffer) source = {canvas: buffer, x: 0, y: 0};
		}

		return true;
	} finally {
		if (buffer) buffer.width = 0;
	}
};

export const drawTransformedBackdropColor = async (
	options: BackdropOptions,
	matrix: DOMMatrix,
	parent: DOMRect,
) => {
	const {context, width, height, scale, left, top} = options;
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
	// Color filters are pointwise. Clip the filtered screen pixels instead of
	// interpolating them twice on the way into and out of panel coordinates.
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
		const clip = new Path2D();
		clip.rect(0, 0, width, height);
		context.clip(clip);
		return await drawBackdropFilter({
			...options,
			left: x,
			top: y,
			width: right - x,
			height: bottom - y,
		});
	} finally {
		context.restore();
	}
};

// The two inputs are premultiplied contributions: foreground paint and the
// remaining backdrop coverage. Add them before applying group opacity once.
export const compositeDeviceBackdrop = ({
	context,
	filter,
	ownerDocument,
	foreground,
	coverage,
	destination,
	sourceWidth,
	sourceHeight,
}: {
	context: OffscreenCanvasRenderingContext2D;
	filter: Extract<BackdropFilter, {type: 'color'}>;
	ownerDocument: Document;
	foreground: OffscreenCanvas;
	coverage: OffscreenCanvas;
	destination: DOMRect;
	sourceWidth: number;
	sourceHeight: number;
}) => {
	const matrix = context.getTransform();
	const output = transformDOMRect({matrix, rect: destination});
	const left = Math.max(0, Math.floor(output.left));
	const top = Math.max(0, Math.floor(output.top));
	const right = Math.min(context.canvas.width, Math.ceil(output.right));
	const bottom = Math.min(context.canvas.height, Math.ceil(output.bottom));
	if (right <= left || bottom <= top) return;
	using color =
		filter.opacity === null
			? makeColorFilter(ownerDocument, filter.value)
			: null;
	const tile = ownerDocument.createElement('canvas');
	context.save();
	try {
		context.resetTransform();
		// A pointwise filter has no sampling halo, so tiles need no padding.
		for (let y = top; y < bottom; y += 4096) {
			for (let x = left; x < right; x += 4096) {
				const width = Math.min(4096, right - x);
				const height = Math.min(4096, bottom - y);
				tile.width = width;
				tile.height = height;
				const surface = tile.getContext('2d');
				if (!surface) throw new Error('Could not create backdrop surface');
				const project = (layer: OffscreenCanvas) => {
					surface.setTransform(
						matrix.a,
						matrix.b,
						matrix.c,
						matrix.d,
						matrix.e - x,
						matrix.f - y,
					);
					surface.drawImage(
						layer,
						0,
						0,
						sourceWidth,
						sourceHeight,
						destination.x,
						destination.y,
						destination.width,
						destination.height,
					);
				};

				project(coverage);
				surface.resetTransform();
				surface.globalCompositeOperation = 'source-in';
				if (color) surface.filter = color.filter;
				else surface.globalAlpha = filter.opacity ?? 1;
				surface.drawImage(
					context.canvas,
					x,
					y,
					width,
					height,
					0,
					0,
					width,
					height,
				);
				surface.filter = 'none';
				surface.globalAlpha = 1;
				surface.globalCompositeOperation = 'lighter';
				project(foreground);
				context.drawImage(tile, x, y);
			}
		}
	} finally {
		tile.width = 0;
		context.restore();
	}
};
