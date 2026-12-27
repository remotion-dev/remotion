import type {InternalState} from '../internal-state';
import {
	hasHardImageEdges,
	supportsProjectedGroups,
} from './has-hard-image-edges';
import {type BackdropCaption, drawRoundedBackdrop} from './round-backdrop';
import {transformIn3d, WebGLUnavailableError} from './transform-in-3d';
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

// When the panel raster and parent share a pixel grid, sample the
// parent directly. This also works without a WebGL context.
const panelOrigin = (plane: BackdropOptions['plane'], scale: number) => {
	if (!plane?.filtered) return null;
	const {matrix, rect, parent, parentScale} = plane;
	if (
		!matrix.is2D ||
		matrix.a * parentScale !== scale ||
		matrix.d * parentScale !== scale ||
		matrix.b !== 0 ||
		matrix.c !== 0
	)
		return null;
	return {
		x: Math.round(rect.x * scale + (matrix.e - parent.x) * parentScale),
		y: Math.round(rect.y * scale + (matrix.f - parent.y) * parentScale),
	};
};

export const drawBackdropColor = async ({
	roundedBox,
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

	// Restore the full mask around the visible sample. A cropped edge
	// is not a new corner of the panel.
	const box = roundedBox ?? new DOMRect(left, top, width, height);
	if (
		roundedBox &&
		(![box.x, box.y, box.width, box.height].every(Number.isInteger) ||
			box.width <= 0 ||
			box.height <= 0 ||
			box.width > 16384 ||
			box.height > 16384 ||
			box.width * box.height > 16 * 1024 ** 2)
	)
		return false;
	const dx = left - box.left;
	const dy = top - box.top;
	const origin = panelOrigin(plane, scale);
	const source =
		origin && plane
			? plane.canvas
			: projectBackdrop(plane, colorState, context.canvas, scale);
	const sx = left + (origin?.x ?? 0);
	const sy = top + (origin?.y ?? 0);
	if (!source) return false;
	using color = makeColorFilter(ownerDocument, filter);
	// SVG fragment references resolve against the canvas's document.
	const layer = ownerDocument.createElement('canvas');
	layer.width = box.width;
	layer.height = box.height;
	try {
		const paint = layer.getContext('2d');
		if (!paint || typeof paint.filter !== 'string') return false;
		paint.filter = color.filter;
		if (paint.filter === 'none') return false;
		paint.drawImage(source, sx, sy, width, height, dx, dy, width, height);
		paint.filter = 'none';
		if (radius > 0)
			return await drawRoundedBackdrop({
				backdropContext: plane?.filteredBackdrop ?? null,
				clipFarEdges: null,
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
							source,
							sx + x - dx,
							sy + y - dy,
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
				left: box.left,
				top: box.top,
				radius,
				tint,
				border,
				shadow,
				paintCaption,
			});
		const target = plane?.filteredBackdrop ?? context;
		target.save();
		try {
			target.resetTransform();
			target.drawImage(layer, left, top);
		} finally {
			target.restore();
		}

		return true;
	} finally {
		layer.width = 0;
		layer.height = 0;
	}
};

// Keep native capture eligibility separate from DOM-only filter chains.
const splitBackdropBlur = (filter: string, filteredPanel: boolean) => {
	if (!filter.includes(' ')) return {before: '', blur: filter, after: ''};
	const parts = filter.split(' ');
	const index = parts.findIndex((part) => part.startsWith('blur('));
	if (index < 0) return null;
	const before = parts.slice(0, index).join(' ');
	const after = parts.slice(index + 1).join(' ');
	// An isolated panel appends its foreground opacity after the backdrop chain.
	const colors = filteredPanel
		? after.replace(/(?:^| )opacity\([\d.e+-]+\)$/, '')
		: after;
	if (
		(before && !isBackdropColorFilter(before)) ||
		(colors && !isBackdropColorFilter(colors))
	)
		return null;
	return {before, after, blur: parts[index]};
};

export const supportsFilteredBackdrop = (filter: string) =>
	Boolean(
		filter &&
		filter !== 'none' &&
		(filter.startsWith('blur(') ||
			isBackdropColorFilter(filter) ||
			(filter.includes('blur(') && splitBackdropBlur(filter, false) !== null)),
	);

const drawBackdropPass = async ({
	localInput,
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
}: BackdropOptions & {localInput: OffscreenCanvas | null}) => {
	if (typeof context.filter !== 'string') return false;

	const chain = colorState
		? splitBackdropBlur(filter, Boolean(plane?.filteredBackdrop))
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
	const origin =
		plane && plane.matrix.isIdentity && scale === 1 && plane.parentScale === 1
			? {x: plane.rect.x - plane.parent.x, y: plane.rect.y - plane.parent.y}
			: panelOrigin(plane, scale);
	const parent = origin ? plane : null;
	// A flat fading panel only needs the inverse affine transform. Keep
	// its sample local to the cutout without uploading a full WebGL texture.
	using projected =
		!localInput && !parent && plane?.fading && plane.matrix.is2D && scale === 1
			? sampleFadingPanel(plane, context.canvas)
			: null;
	const source =
		localInput ??
		(parent
			? parent.canvas
			: (projected?.canvas ??
				projectBackdrop(plane, colorState, context.canvas, scale)));
	const sourceLeft = localInput ? left : left + (origin?.x ?? 0);
	const sourceTop = localInput ? top : top + (origin?.y ?? 0);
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
	// Mirroring has copied the complete input into a separate canvas.
	// Replace the first pass, including translucent pixels at rounded corners.
	if (localInput && plane?.filteredBackdrop) {
		plane.filteredBackdrop.clearRect(0, 0, localInput.width, localInput.height);
	}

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
					backdropContext: plane?.filteredBackdrop ?? null,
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

		const target = plane?.filteredBackdrop ?? context;
		target.save();
		try {
			target.resetTransform();
			if (resized) target.drawImage(resized, left, top);
			else
				target.drawImage(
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
			target.restore();
		}

		return true;
	} finally {
		backdrop.width = 0;
		backdrop.height = 0;
	}
};

export const drawBackdropBlur = (options: BackdropOptions) =>
	drawBackdropPass({...options, localInput: null});

// Apply the panel blur to both the foreground and the sampled backdrop.
// Keep two blur passes when a backdrop already has one. Their sampling
// grids, edge mirroring and any intervening color adjustments matter.
export const drawPanelBlur = async (
	options: BackdropOptions,
	filter: string,
) => {
	const {plane} = options;
	if (!plane?.filteredBackdrop) return false;
	if (isBackdropColorFilter(options.filter)) {
		return drawBackdropBlur({
			...options,
			filter: options.filter + ' ' + filter,
		});
	}

	// The first pass writes into the isolated backdrop, without applying
	// the rounded clip or painting the border and tint twice.
	if (!(await drawBackdropBlur({...options, radius: 0}))) return false;
	return drawBackdropPass({
		...options,
		localInput: plane.filteredBackdrop.canvas,
		filter,
	});
};

// Sample in panel coordinates so blur mirrors the panel edges, not the
// axis-aligned bounds of the rotated rectangle.
export const drawRotatedBackdrop = async (
	options: BackdropOptions,
	matrix: DOMMatrix,
	parent: DOMRect,
	colorFilter: boolean,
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
			const clip = new Path2D();
			clip.rect(0, 0, width, height);
			context.clip(clip);
			return await drawBackdropColor({
				...options,
				left: x,
				top: y,
				width: right - x,
				height: bottom - y,
			});
		} finally {
			context.restore();
		}
	}

	const layer = new OffscreenCanvas(width, height);
	try {
		const ctx = layer.getContext('2d');
		if (!ctx) return false;
		ctx.setTransform(panel.inverse());
		ctx.drawImage(context.canvas, 0, 0);
		ctx.resetTransform();
		// The source is already present on the destination canvas. Keep only
		// the filtered result here to avoid blending translucent pixels twice.
		ctx.globalCompositeOperation = 'copy';
		if (!(await drawBackdropBlur({...options, context: ctx, left: 0, top: 0})))
			return false;
		context.save();
		try {
			context.setTransform(panel);
			context.drawImage(layer, 0, 0);
		} finally {
			context.restore();
		}

		return true;
	} finally {
		layer.width = 0;
		layer.height = 0;
	}
};

const backdropOptions = (
	ownerDocument: Document,
	internalState: InternalState,
) => ({
	ownerDocument,
	scale: 1,
	colorState: internalState,
	tint: 'rgba(0, 0, 0, 0)',
	border: null,
	shadow: null,
	paintCaption: null,
	plane: null,
	enlarged: false,
});

export const filterPanel = async (
	foreground: OffscreenCanvasRenderingContext2D,
	filter: string,
	ownerDocument: Document,
	internalState: InternalState,
) => {
	const options = backdropOptions(ownerDocument, internalState);
	// Use the same sRGB matrix on the foreground. Canvas brightness
	// truncates half-white to 127 instead of rounding to 128.
	foreground.save();
	try {
		foreground.globalCompositeOperation = 'copy';
		foreground.globalAlpha = 1;
		return await drawBackdropColor({
			...options,
			context: foreground,
			filter,
			radius: 0,
			roundedBox: null,
			left: 0,
			top: 0,
			width: foreground.canvas.width,
			height: foreground.canvas.height,
		});
	} finally {
		foreground.restore();
	}
};

export const drawFilteredBackdrop = async ({
	context,
	foreground,
	box,
	sample,
	ownerDocument,
	filter,
	backdrop,
	radius,
	internalState,
}: {
	context: OffscreenCanvasRenderingContext2D;
	foreground: OffscreenCanvasRenderingContext2D;
	box: DOMRect;
	sample: DOMRect;
	ownerDocument: Document;
	filter: string | null;
	backdrop: string;
	radius: number;
	internalState: InternalState;
}) => {
	if (sample.width <= 0 || sample.height <= 0) return false;
	const left = Math.max(0, sample.left);
	const top = Math.max(0, sample.top);
	const options = backdropOptions(ownerDocument, internalState);
	// Chrome filters the backdrop and foreground separately. A translucent
	// tint can clamp before the two surfaces are composited.
	const draw = isBackdropColorFilter(backdrop)
		? drawBackdropColor
		: drawBackdropBlur;
	const painted = await draw({
		...options,
		context,
		filter: filter ? backdrop + ' ' + filter : backdrop,
		radius,
		roundedBox: radius > 0 ? box : null,
		left,
		top,
		width: Math.min(context.canvas.width, sample.right) - left,
		height: Math.min(context.canvas.height, sample.bottom) - top,
	});
	// The return value says whether the foreground filter was applied.
	// A drop shadow belongs only to the foreground alpha, so leave it
	// for the normal CSS filter pass after painting the backdrop.
	if (!painted || !filter) return false;
	return filterPanel(foreground, filter, ownerDocument, internalState);
};
