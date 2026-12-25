import type {InternalState} from '../internal-state';
import {getBackgroundImageRect} from './background-image-rect';
import {getNarrowerRect} from './clamp-rect-to-parent-bounds';
import {parseUrlFunction} from './mask-image';
import {isWebKit} from './opacity';
import {
	createCanvasGradient,
	type LinearGradientInfo,
	getCanvasGradientRange,
	parseLinearGradient,
	resolveColorStops,
} from './parse-linear-gradient';
import {getRasterImage} from './raster-image-loader';
import {transformDOMRect} from './transform-rect-with-matrix';

export const isColorTransparent = (color: string) => {
	return (
		color === 'transparent' ||
		(color.startsWith('rgba') &&
			(color.endsWith(', 0)') || color.endsWith(',0')))
	);
};

// Space repeats pin the first and last tiles to the positioning area. When
// fewer than two fit, CSS uses the positioned image once instead.
const getTilePositions = ({
	repeat,
	start,
	size,
	areaStart,
	areaSize,
	paintStart,
	paintEnd,
}: {
	repeat: string;
	start: number;
	size: number;
	areaStart: number;
	areaSize: number;
	paintStart: number;
	paintEnd: number;
}) => {
	const count = Math.floor(areaSize / size);
	if (repeat === 'no-repeat' || count < 2) return [start];
	const stride = (areaSize - size) / (count - 1);
	const origin = areaStart;
	const positions: number[] = [];
	let cursor = origin + Math.floor((paintStart - origin) / stride) * stride;
	for (; cursor < paintEnd; cursor += stride) {
		if (cursor + size > paintStart) positions.push(cursor);
	}

	return positions;
};

type RadialAxisCoord = {
	readonly fraction: number;
	readonly px: number;
	readonly absolute: boolean;
};

type RadialShapeClause = {
	readonly circle: boolean;
	readonly sizeKeyword:
		| 'closest-side'
		| 'farthest-side'
		| 'closest-corner'
		| 'farthest-corner'
		| null;
	readonly posX: RadialAxisCoord;
	readonly posY: RadialAxisCoord;
	readonly radiusX: number;
	readonly radiusY: number;
	readonly radiusXPx: number | null;
	readonly radiusYPx: number | null;
};

const parseRadialPositionToken = (token: string): RadialAxisCoord | null => {
	if (token === 'center') return {fraction: 0.5, px: 0, absolute: false};
	if (token === 'left' || token === 'top')
		return {fraction: 0, px: 0, absolute: false};
	if (token === 'right' || token === 'bottom')
		return {fraction: 1, px: 0, absolute: false};
	if (token.endsWith('%')) {
		const value = Number(token.slice(0, -1));
		return Number.isFinite(value)
			? {fraction: value / 100, px: 0, absolute: false}
			: null;
	}

	if (token.endsWith('px')) {
		const value = Number(token.slice(0, -2));
		return Number.isFinite(value)
			? {fraction: 0, px: value, absolute: true}
			: null;
	}

	if (token === '0') return {fraction: 0, px: 0, absolute: false};
	return null;
};

const parseRadialPosition = (
	posStr: string,
): {readonly x: RadialAxisCoord; readonly y: RadialAxisCoord} | null => {
	const tokens = posStr.trim().split(/\s+/).filter(Boolean);
	const center: RadialAxisCoord = {fraction: 0.5, px: 0, absolute: false};
	if (tokens.length === 1) {
		const token = tokens[0].toLowerCase();
		if (token === 'top' || token === 'bottom') {
			const y = parseRadialPositionToken(token);
			return y ? {x: center, y} : null;
		}

		const x = parseRadialPositionToken(token);
		return x ? {x, y: center} : null;
	}

	if (tokens.length === 2) {
		let [a, b] = tokens.map((token) => token.toLowerCase());
		if (a === 'top' || a === 'bottom' || b === 'left' || b === 'right') {
			[a, b] = [b, a];
		}

		if (a === 'top' || a === 'bottom' || b === 'left' || b === 'right') {
			return null;
		}

		const x = parseRadialPositionToken(a);
		const y = parseRadialPositionToken(b);
		return x && y ? {x, y} : null;
	}

	return null;
};

const parseRadialShapeClause = (
	firstPart: string,
): RadialShapeClause | null => {
	if (!firstPart) return null;
	const atMatch = /^(?:(.*?)\s+)?at\s+(.+)$/i.exec(firstPart);
	let posX: RadialAxisCoord = {fraction: 0.5, px: 0, absolute: false};
	let posY: RadialAxisCoord = {fraction: 0.5, px: 0, absolute: false};
	if (atMatch) {
		const parsedPos = parseRadialPosition(atMatch[2]);
		if (!parsedPos) return null;
		posX = parsedPos.x;
		posY = parsedPos.y;
	}

	const rawShapePart = atMatch !== null ? atMatch[1] : firstPart;
	const shapePart = (rawShapePart ?? '').trim();
	const shapeTokens = shapePart ? shapePart.split(/\s+/).filter(Boolean) : [];
	if (!atMatch && shapeTokens.length === 0) return null;

	let explicitShape: 'circle' | 'ellipse' | null = null;
	const sizeTokens: string[] = [];
	for (const token of shapeTokens) {
		const lower = token.toLowerCase();
		if ((lower === 'circle' || lower === 'ellipse') && explicitShape === null) {
			explicitShape = lower;
		} else {
			sizeTokens.push(lower);
		}
	}

	let circle = false;
	let sizeKeyword: RadialShapeClause['sizeKeyword'] = 'farthest-corner';
	let radiusX = Math.SQRT1_2;
	let radiusY = Math.SQRT1_2;
	let radiusXPx: number | null = null;
	let radiusYPx: number | null = null;

	if (sizeTokens.length === 0) {
		if (!atMatch && explicitShape === null) return null;
		circle = explicitShape === 'circle';
	} else if (
		sizeTokens.length === 1 &&
		(sizeTokens[0] === 'closest-side' ||
			sizeTokens[0] === 'farthest-side' ||
			sizeTokens[0] === 'closest-corner' ||
			sizeTokens[0] === 'farthest-corner')
	) {
		sizeKeyword = sizeTokens[0];
		circle = explicitShape === 'circle';
		if (sizeKeyword === 'closest-side' || sizeKeyword === 'farthest-side') {
			radiusX = 0.5;
			radiusY = 0.5;
		}
	} else if (
		sizeTokens.length === 1 &&
		explicitShape !== 'ellipse' &&
		/^[\d.]+px$/.test(sizeTokens[0])
	) {
		circle = true;
		sizeKeyword = null;
		radiusXPx = Number(sizeTokens[0].slice(0, -2));
		radiusYPx = radiusXPx;
	} else if (sizeTokens.length === 2 && explicitShape !== 'circle') {
		circle = false;
		sizeKeyword = null;
		const parseRadius = (token: string) => {
			if (token.endsWith('%')) {
				return {pct: Number(token.slice(0, -1)) / 100, px: null};
			}

			if (token.endsWith('px')) {
				return {pct: 0, px: Number(token.slice(0, -2))};
			}

			if (token === '0') {
				return {pct: 0, px: 0};
			}

			return null;
		};

		const rx = parseRadius(sizeTokens[0]);
		const ry = parseRadius(sizeTokens[1]);
		if (
			!rx ||
			!ry ||
			!Number.isFinite(rx.px ?? rx.pct) ||
			!Number.isFinite(ry.px ?? ry.pct) ||
			(rx.px ?? rx.pct) < 0 ||
			(ry.px ?? ry.pct) < 0
		) {
			return null;
		}

		radiusX = rx.pct;
		radiusY = ry.pct;
		radiusXPx = rx.px;
		radiusYPx = ry.px;
	} else {
		return null;
	}

	return {
		circle,
		sizeKeyword,
		posX,
		posY,
		radiusX,
		radiusY,
		radiusXPx,
		radiusYPx,
	};
};

// A tile larger than the viewport can intersect it at most twice per
// axis. Draw those fragments at viewport density rather than scaling a
// full tile down to the canvas allocation limit and stretching it back.
const radialAxis = ({
	start,
	size,
	viewStart,
	viewSize,
	repeat,
	limit,
}: {
	start: number;
	size: number;
	viewStart: number;
	viewSize: number;
	repeat: boolean;
	limit: number;
}) => {
	if (!repeat) {
		const from = Math.max(start, viewStart);
		return {
			from,
			length: Math.min(start + size, viewStart + viewSize) - from,
			repeat: false,
			offsets: [start - from],
		};
	}

	if (size <= limit || size < viewSize)
		return {from: start, length: size, repeat: true, offsets: [0]};
	const first =
		start - viewStart + Math.floor((viewStart - start) / size) * size;
	return {
		from: viewStart,
		length: viewSize,
		repeat: false,
		offsets: first + size < viewSize ? [first, first + size] : [first],
	};
};

const getPatternRepeat = (backgroundRepeat: string) => {
	const repeatStyle = backgroundRepeat.replace(/round/g, 'repeat');
	return (
		(
			{
				'repeat repeat': 'repeat',
				'no-repeat no-repeat': 'no-repeat',
				'repeat no-repeat': 'repeat-x',
				'no-repeat repeat': 'repeat-y',
			} as Record<string, string>
		)[repeatStyle] ?? repeatStyle
	);
};

// Chromium allocates gaps in 1/64 CSS pixel layout units.
const tileStride = (
	size: number,
	area: number,
	count: number,
	chromium: boolean,
) => {
	if (count < 2) return size;
	const gap = (area - size * count) / (count - 1);
	return size + (chromium ? Math.floor(gap * 64) / 64 : gap);
};

// Crop on the original tile's pixel grid so that resampling preserves
// both the phase of the repeat and the color of hard stops.
const gradientAxis = ({
	start,
	length,
	scale,
	translation,
	viewport,
	repeat,
	extent,
	aligned,
	reduction,
}: {
	start: number;
	length: number;
	scale: number;
	translation: number;
	viewport: number;
	repeat: boolean;
	extent: number;
	aligned: boolean;
	reduction: number;
}) => {
	const pixels = Math.ceil(length * scale * reduction);
	const size = Math.max(1, Math.min(extent, pixels));
	const full = {
		repeat,
		origin: start,
		pixels: size,
		density: size / length,
		offsets: [0],
	};
	if (
		aligned &&
		length * scale > extent &&
		length * scale >= viewport &&
		Number.isFinite(pixels) &&
		pixels > 0 &&
		viewport > 0 &&
		viewport <= 4096
	) {
		const density = pixels / length;
		const visible = (-translation / scale - start) * density;
		// One extra texel at each end supplies bilinear neighbors.
		const from = Math.floor(visible) - 1;
		const to = Math.ceil(visible + (viewport * density) / scale) + 1;
		// Include the sampling border in the allocation limit.
		if (
			!Number.isSafeInteger(from) ||
			!Number.isSafeInteger(to) ||
			to - from > 4096
		)
			return full;
		const first = repeat ? Math.floor(from / pixels) : 0;
		const last = repeat ? Math.ceil(to / pixels) - 1 : 0;
		return {
			repeat: false,
			origin: start + from / density,
			pixels: to - from,
			density,
			offsets: Array.from(
				{length: last - first + 1},
				(_, i) => (first + i) * length,
			),
		};
	}

	return full;
};

// WebKit dithers CanvasGradient fills even across constant-color runs.
// Paint solid bands only when every transition lands on a device pixel.
const getSolidBands = ({
	gradient,
	rect,
	clip,
	ctx,
	offsetLeft,
	offsetTop,
}: {
	gradient: LinearGradientInfo;
	rect: DOMRect;
	clip: DOMRect;
	ctx: OffscreenCanvasRenderingContext2D;
	offsetLeft: number;
	offsetTop: number;
}) => {
	const matrix = ctx.getTransform();
	if (
		matrix.b !== 0 ||
		matrix.c !== 0 ||
		ctx.globalCompositeOperation !== 'source-over' ||
		(ctx.filter && ctx.filter !== 'none')
	)
		return null;
	const angle = ((gradient.angle % 360) + 360) % 360;
	const horizontal = angle === 90 || angle === 270;
	const extent = horizontal ? rect.width : rect.height;
	const start = horizontal ? rect.left : rect.top;
	const reverse = angle === 0 || angle === 270;
	const stops = resolveColorStops(gradient.colorStops, extent);
	const bands: {rect: DOMRect; color: string}[] = [];
	let previous = 0;
	for (let i = 0; i < stops.length; i++) {
		const stop = stops[i];
		const next = stops[i + 1];
		if (next && next.color === stop.color) continue;
		if (next && next.position !== stop.position) return null;
		const end = next
			? Math.max(0, Math.min(extent, stop.position * extent))
			: extent;
		if (end <= previous) continue;
		const edge = start + (reverse ? extent - end : end);
		if (
			end < extent &&
			!Number.isInteger(
				horizontal
					? (edge - offsetLeft) * matrix.a + matrix.e
					: (edge - offsetTop) * matrix.d + matrix.f,
			)
		)
			return null;
		const origin = start + (reverse ? extent - end : previous);
		const band = horizontal
			? new DOMRect(origin, rect.top, end - previous, rect.height)
			: new DOMRect(rect.left, origin, rect.width, end - previous);
		const visible = getNarrowerRect({firstRect: band, secondRect: clip});
		if (visible.width > 0 && visible.height > 0)
			bands.push({rect: visible, color: stop.color});
		previous = end;
	}

	return bands;
};

export const getBackgroundFill = async ({
	pixelated,
	backgroundImage,
	backgroundPosition,
	backgroundSize,
	backgroundRepeat,
	internalState,
	positioningArea,
	contextToDraw,
	boundingRect,
	offsetLeft,
	offsetTop,
}: {
	backgroundImage: string;
	pixelated: boolean;
	backgroundPosition: string;
	backgroundSize: string;
	backgroundRepeat: string;
	internalState: InternalState;
	positioningArea: DOMRect;
	contextToDraw: OffscreenCanvasRenderingContext2D;
	boundingRect: DOMRect;
	offsetLeft: number;
	offsetTop: number;
}): Promise<
	| CanvasGradient
	| {bands: {rect: DOMRect; color: string}[]}
	| CanvasPattern
	| {pattern: CanvasPattern; clip: DOMRect}
	| {image: ImageBitmap; rects: Iterable<DOMRect>}
	| null
> => {
	if (backgroundImage && backgroundImage !== 'none') {
		const url = parseUrlFunction(backgroundImage);
		if (url !== null) {
			const image = await getRasterImage({
				src: url,
				state: internalState.rasterImageLoaderState,
				sourceProperty: 'background-image',
			});
			const rect = getBackgroundImageRect({
				backgroundPosition,
				backgroundSize,
				backgroundRepeat,
				positioningArea,
				intrinsicSize: image,
			});
			if (rect.width === 0 || rect.height === 0) return null;
			const [repeatX, repeatY = repeatX] = backgroundRepeat.split(/\s+/);
			if (repeatX === 'space' || repeatY === 'space') {
				if (
					![repeatX, repeatY].every((value) =>
						['space', 'no-repeat'].includes(value),
					)
				) {
					throw new Error(`Unsupported background-repeat: ${backgroundRepeat}`);
				}

				const xs = getTilePositions({
					repeat: repeatX,
					start: rect.left,
					size: rect.width,
					areaStart: positioningArea.left,
					areaSize: positioningArea.width,
					paintStart: boundingRect.left,
					paintEnd: boundingRect.right,
				});
				const ys = getTilePositions({
					repeat: repeatY,
					start: rect.top,
					size: rect.height,
					areaStart: positioningArea.top,
					areaSize: positioningArea.height,
					paintStart: boundingRect.top,
					paintEnd: boundingRect.bottom,
				});
				return {
					image,
					rects: (function* () {
						for (const x of xs) {
							for (const y of ys)
								yield new DOMRect(x, y, rect.width, rect.height);
						}
					})(),
				};
			}

			const repetition = getPatternRepeat(backgroundRepeat);
			if (!['repeat', 'repeat-x', 'repeat-y', 'no-repeat'].includes(repetition))
				throw new Error(`Unsupported background-repeat: ${backgroundRepeat}`);
			// A single round tile with no overflow uses edge-clamped image sampling.
			if (
				repetition === 'no-repeat' ||
				((backgroundRepeat === 'round' || backgroundRepeat === 'round round') &&
					rect.width === positioningArea.width &&
					rect.height === positioningArea.height &&
					rect.left === positioningArea.left &&
					rect.top === positioningArea.top &&
					boundingRect.left === positioningArea.left &&
					boundingRect.top === positioningArea.top &&
					boundingRect.width === positioningArea.width &&
					boundingRect.height === positioningArea.height)
			)
				return {image, rects: [rect]};
			// WebKit interpolates a scaled CanvasPattern even with smoothing disabled.
			// Pre-scale only when enlarging. Shrinking in CSS pixels would discard
			// source detail that a transform or render scale can make visible.
			let tile: ImageBitmap | OffscreenCanvas = image;
			if (
				pixelated &&
				isWebKit(navigator.userAgent) &&
				rect.width >= image.width &&
				rect.height >= image.height &&
				(rect.width > image.width || rect.height > image.height) &&
				Number.isInteger(rect.width) &&
				Number.isInteger(rect.height) &&
				rect.width <= 4096 &&
				rect.height <= 4096 &&
				rect.width * rect.height <= 4194304
			) {
				tile = new OffscreenCanvas(rect.width, rect.height);
				const ctx = tile.getContext('2d');
				if (!ctx) throw new Error('Could not create background tile context');
				ctx.imageSmoothingEnabled = false;
				ctx.drawImage(image, 0, 0, rect.width, rect.height);
			}

			const pattern = contextToDraw.createPattern(tile, repetition);
			if (!pattern)
				throw new Error('Could not create raster background pattern');
			pattern.setTransform(
				new DOMMatrix()
					.translate(rect.left - offsetLeft, rect.top - offsetTop)
					.scale(rect.width / tile.width, rect.height / tile.height),
			);
			return pattern;
		}

		const radialMatch = /^radial-gradient\((.*)\)$/i.exec(
			backgroundImage.trim(),
		);
		if (radialMatch) {
			const parts = radialMatch[1].split(/,(?![^(]*\))/);
			const firstPart = parts[0].trim();
			const shapeClause = parseRadialShapeClause(firstPart);
			const hasShape = shapeClause !== null;
			const canUseFirstPartAsColorStop =
				!hasShape &&
				!/\bat\b|^(?:circle|ellipse|closest-|farthest-)/i.test(firstPart) &&
				parseLinearGradient(`linear-gradient(${firstPart})`) !== null;
			if (hasShape || canUseFirstPartAsColorStop) {
				const stops = parseLinearGradient(
					`linear-gradient(${parts.slice(hasShape ? 1 : 0).join(',')})`,
				);
				if (stops) {
					const layerRepeat = backgroundRepeat.split(',')[0].trim();
					const rect = getBackgroundImageRect({
						backgroundPosition,
						backgroundSize,
						backgroundRepeat: layerRepeat,
						positioningArea,
						intrinsicSize: null,
					});
					if (!(rect.width > 0 && rect.height > 0)) {
						return null;
					}

					const shape: RadialShapeClause = shapeClause ?? {
						circle: false,
						sizeKeyword: 'farthest-corner',
						posX: {fraction: 0.5, px: 0, absolute: false},
						posY: {fraction: 0.5, px: 0, absolute: false},
						radiusX: Math.SQRT1_2,
						radiusY: Math.SQRT1_2,
						radiusXPx: null,
						radiusYPx: null,
					};
					const cx = shape.posX.absolute
						? shape.posX.px
						: rect.width * shape.posX.fraction;
					const cy = shape.posY.absolute
						? shape.posY.px
						: rect.height * shape.posY.fraction;
					const dxMin = Math.min(Math.abs(cx), Math.abs(rect.width - cx));
					const dxMax = Math.max(Math.abs(cx), Math.abs(rect.width - cx));
					const dyMin = Math.min(Math.abs(cy), Math.abs(rect.height - cy));
					const dyMax = Math.max(Math.abs(cy), Math.abs(rect.height - cy));
					let radiusX: number;
					let radiusY: number;
					if (shape.sizeKeyword === 'closest-side') {
						radiusX = shape.circle ? Math.min(dxMin, dyMin) : dxMin;
						radiusY = shape.circle ? radiusX : dyMin;
					} else if (shape.sizeKeyword === 'farthest-side') {
						radiusX = shape.circle ? Math.max(dxMax, dyMax) : dxMax;
						radiusY = shape.circle ? radiusX : dyMax;
					} else if (shape.sizeKeyword === 'closest-corner') {
						radiusX = shape.circle
							? Math.hypot(dxMin, dyMin)
							: dxMin * Math.SQRT2;
						radiusY = shape.circle ? radiusX : dyMin * Math.SQRT2;
					} else if (shape.sizeKeyword === 'farthest-corner') {
						radiusX = shape.circle
							? Math.hypot(dxMax, dyMax)
							: dxMax * Math.SQRT2;
						radiusY = shape.circle ? radiusX : dyMax * Math.SQRT2;
					} else {
						radiusX =
							shape.radiusXPx !== null
								? shape.radiusXPx
								: rect.width * shape.radiusX;
						radiusY = shape.circle
							? radiusX
							: shape.radiusYPx !== null
								? shape.radiusYPx
								: rect.height * shape.radiusY;
					}

					const positionedRect = new DOMRect(
						rect.left - offsetLeft,
						rect.top - offsetTop,
						rect.width,
						rect.height,
					);
					const targetTransform = contextToDraw.getTransform();
					const inverse = targetTransform.inverse();
					const hasValidInverse =
						Number.isFinite(inverse.a) &&
						Number.isFinite(inverse.b) &&
						Number.isFinite(inverse.c) &&
						Number.isFinite(inverse.d) &&
						Number.isFinite(inverse.e) &&
						Number.isFinite(inverse.f);
					// Repeating a viewport crop changes both the tile period and its phase.
					const repeat = getPatternRepeat(layerRepeat);
					const tileX =
						(repeat === 'repeat' || repeat === 'repeat-x') &&
						(rect.left > boundingRect.left || rect.right < boundingRect.right);
					const tileY =
						(repeat === 'repeat' || repeat === 'repeat-y') &&
						(rect.top > boundingRect.top || rect.bottom < boundingRect.bottom);
					const densityX =
						Math.hypot(targetTransform.a, targetTransform.b) || 1;
					const densityY =
						Math.hypot(targetTransform.c, targetTransform.d) || 1;
					const maxExtent = Math.max(
						contextToDraw.canvas.width,
						contextToDraw.canvas.height,
					);
					const viewport = hasValidInverse
						? transformDOMRect({
								rect: new DOMRect(
									0,
									0,
									contextToDraw.canvas.width,
									contextToDraw.canvas.height,
								),
								matrix: inverse,
							})
						: positionedRect;
					const horizontal = radialAxis({
						start: positionedRect.x,
						size: positionedRect.width,
						viewStart: viewport.x,
						viewSize: viewport.width,
						repeat: tileX,
						limit: maxExtent / densityX,
					});
					const vertical = radialAxis({
						start: positionedRect.y,
						size: positionedRect.height,
						viewStart: viewport.y,
						viewSize: viewport.height,
						repeat: tileY,
						limit: maxExtent / densityY,
					});
					const crop = new DOMRect(
						horizontal.from,
						vertical.from,
						horizontal.length,
						vertical.length,
					);
					if (!(crop.width > 0 && crop.height > 0)) return null;
					const width = Math.max(
						1,
						Math.min(maxExtent, Math.ceil(crop.width * densityX)),
					);
					const height = Math.max(
						1,
						Math.min(maxExtent, Math.ceil(crop.height * densityY)),
					);
					const canvas = new OffscreenCanvas(width, height);
					const ctx = canvas.getContext('2d');
					if (!ctx) throw new Error('Could not get radial gradient context');
					if (radiusX === 0 || radiusY === 0) {
						const finalStop = stops.colorStops[stops.colorStops.length - 1];
						ctx.fillStyle = finalStop.color;
						ctx.fillRect(0, 0, width, height);
					} else {
						ctx.scale(width / crop.width, height / crop.height);
						// Canvas radial gradients cannot start below radius 0.
						const colorStops = resolveColorStops(stops.colorStops, radiusX).map(
							(stop) => ({...stop, position: Math.max(0, stop.position)}),
						);
						const {end, toCanvasOffset} = getCanvasGradientRange(colorStops);
						const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, end);
						for (const stop of colorStops)
							gradient.addColorStop(toCanvasOffset(stop.position), stop.color);
						ctx.fillStyle = gradient;
						for (const y of vertical.offsets) {
							for (const x of horizontal.offsets) {
								ctx.save();
								ctx.translate(x + cx, y + cy);
								ctx.scale(radiusX, radiusY);
								ctx.fillRect(
									-cx / radiusX,
									-cy / radiusY,
									rect.width / radiusX,
									rect.height / radiusY,
								);
								ctx.restore();
							}
						}
					}

					const pattern = contextToDraw.createPattern(
						canvas,
						horizontal.repeat
							? vertical.repeat
								? 'repeat'
								: 'repeat-x'
							: vertical.repeat
								? 'repeat-y'
								: 'no-repeat',
					);
					pattern?.setTransform(
						new DOMMatrix()
							.translate(crop.left, crop.top)
							.scale(crop.width / width, crop.height / height),
					);
					return pattern;
				}
			}
		}

		const gradientInfo = parseLinearGradient(backgroundImage);
		if (gradientInfo) {
			const layerRepeat = backgroundRepeat.split(',')[0].trim();
			const rect = getBackgroundImageRect({
				backgroundRepeat: layerRepeat,
				backgroundPosition,
				backgroundSize,
				positioningArea,
				intrinsicSize: null,
			});

			if (!(rect.width > 0 && rect.height > 0)) return null;
			// Each space tile includes a transparent gutter. Two or more tiles
			// anchor to the positioning area and ignore background-position.
			const [rx, ry = rx] = layerRepeat.split(/\s+/);
			const columns =
				rx === 'space' ? Math.floor(positioningArea.width / rect.width) : 0;
			const rows =
				ry === 'space' ? Math.floor(positioningArea.height / rect.height) : 0;
			const chromium = /Chrome\/|Chromium\//.test(navigator.userAgent);
			const strideX = tileStride(
				rect.width,
				positioningArea.width,
				columns,
				chromium,
			);
			const strideY = tileStride(
				rect.height,
				positioningArea.height,
				rows,
				chromium,
			);
			if (columns > 1) rect.x = positioningArea.left;
			if (rows > 1) rect.y = positioningArea.top;

			// The origin sizes the tile. The clip may expose adjacent tiles
			// underneath a transparent border. Keep the direct gradient when
			// the paint area fits within a single tile.
			if (
				rect.left > boundingRect.left ||
				rect.right < boundingRect.right ||
				rect.top > boundingRect.top ||
				rect.bottom < boundingRect.bottom
			) {
				const repeat = getPatternRepeat(
					layerRepeat.includes('space')
						? [
								rx === 'space' ? (columns > 1 ? 'repeat' : 'no-repeat') : rx,
								ry === 'space' ? (rows > 1 ? 'repeat' : 'no-repeat') : ry,
							].join(' ')
						: layerRepeat,
				);
				const matrix = contextToDraw.getTransform();
				const extent = Math.min(
					4096,
					Math.max(contextToDraw.canvas.width, contextToDraw.canvas.height),
				);
				const aligned =
					matrix.b === 0 && matrix.c === 0 && matrix.a > 0 && matrix.d > 0;
				// Chromium caps repeated picture tiles at 2048² pixels before
				// rounding each dimension up. A single non-repeating fill stays sharp.
				const area = strideX * strideY * matrix.a * matrix.d;
				const reduction =
					aligned &&
					repeat !== 'no-repeat' &&
					area > 2048 ** 2 &&
					(strideX * matrix.a > extent || strideY * matrix.d > extent) &&
					chromium
						? 2048 / Math.sqrt(area)
						: 1;
				const x = gradientAxis({
					reduction,
					start: rect.left - offsetLeft,
					length: strideX,
					scale: Math.hypot(matrix.a, matrix.b),
					translation: matrix.e,
					viewport: contextToDraw.canvas.width,
					repeat: repeat === 'repeat' || repeat === 'repeat-x',
					extent,
					aligned,
				});
				const y = gradientAxis({
					reduction,
					start: rect.top - offsetTop,
					length: strideY,
					scale: Math.hypot(matrix.c, matrix.d),
					translation: matrix.f,
					viewport: contextToDraw.canvas.height,
					repeat: repeat === 'repeat' || repeat === 'repeat-y',
					extent,
					aligned,
				});
				const canvas = new OffscreenCanvas(x.pixels, y.pixels);
				const ctx = canvas.getContext('2d');
				if (!ctx) throw new Error('Could not get linear gradient context');
				ctx.scale(x.density, y.density);
				for (const dx of x.offsets) {
					for (const dy of y.offsets) {
						const left = offsetLeft + x.origin - dx;
						const top = offsetTop + y.origin - dy;
						ctx.fillStyle = createCanvasGradient({
							tileEngine: chromium
								? 'chromium'
								: isWebKit(navigator.userAgent)
									? 'webkit'
									: null,
							ctx,
							rect,
							gradientInfo,
							offsetLeft: left,
							offsetTop: top,
							cssPixelsPerUnit: 1,
						});
						ctx.fillRect(
							rect.left - left,
							rect.top - top,
							rect.width,
							rect.height,
						);
					}
				}

				// A one-axis CanvasPattern changes interpolation at fractional gaps.
				// Repeat in both directions and limit the fill to one tile on the
				// non-repeating axis when its edges are device-pixel aligned.
				const clipAxis =
					chromium &&
					aligned &&
					layerRepeat.includes('space') &&
					((repeat === 'repeat-x' &&
						x.repeat &&
						y.density === matrix.d &&
						Number.isInteger(y.origin * matrix.d + matrix.f)) ||
						(repeat === 'repeat-y' &&
							y.repeat &&
							x.density === matrix.a &&
							Number.isInteger(x.origin * matrix.a + matrix.e)));

				// Cropped axes already include neighboring tiles at the viewport edges.
				const pattern = contextToDraw.createPattern(
					canvas,
					clipAxis
						? 'repeat'
						: x.repeat
							? y.repeat
								? 'repeat'
								: 'repeat-x'
							: y.repeat
								? 'repeat-y'
								: 'no-repeat',
				);
				pattern?.setTransform(
					new DOMMatrix()
						.translate(x.origin, y.origin)
						.scale(1 / x.density, 1 / y.density),
				);
				if (clipAxis && pattern) {
					const clip = getNarrowerRect({
						firstRect: boundingRect,
						secondRect: x.repeat
							? new DOMRect(
									boundingRect.left,
									rect.top,
									boundingRect.width,
									rect.height,
								)
							: new DOMRect(
									rect.left,
									boundingRect.top,
									rect.width,
									boundingRect.height,
								),
					});
					if (clip.width <= 0 || clip.height <= 0) return null;
					return {pattern, clip};
				}

				return pattern;
			}

			if (gradientInfo.angle % 90 === 0 && isWebKit(navigator.userAgent)) {
				const bands = getSolidBands({
					gradient: gradientInfo,
					rect,
					clip: boundingRect,
					ctx: contextToDraw,
					offsetLeft,
					offsetTop,
				});
				if (bands) return {bands};
			}

			const gradient = createCanvasGradient({
				tileEngine: null,
				ctx: contextToDraw,
				rect,
				gradientInfo,
				offsetLeft,
				offsetTop,
				cssPixelsPerUnit: 1,
			});

			return gradient;
		}
	}

	return null;
};
