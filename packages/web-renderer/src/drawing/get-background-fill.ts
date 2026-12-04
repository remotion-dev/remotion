import type {InternalState} from '../internal-state';
import {getBackgroundImageRect} from './background-image-rect';
import {getNarrowerRect} from './clamp-rect-to-parent-bounds';
import {parseUrlFunction} from './mask-image';
import {
	createCanvasGradient,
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

export const getBackgroundFill = async ({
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
	| CanvasPattern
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

			const repeatStyle = backgroundRepeat.replace(/round/g, 'repeat');
			const repetition =
				(
					{
						'repeat repeat': 'repeat',
						'no-repeat no-repeat': 'no-repeat',
						'repeat no-repeat': 'repeat-x',
						'no-repeat repeat': 'repeat-y',
					} as Record<string, string>
				)[repeatStyle] ?? repeatStyle;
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
			const pattern = contextToDraw.createPattern(image, repetition);
			if (!pattern)
				throw new Error('Could not create raster background pattern');
			pattern.setTransform(
				new DOMMatrix()
					.translate(rect.left - offsetLeft, rect.top - offsetTop)
					.scale(rect.width / image.width, rect.height / image.height),
			);
			return pattern;
		}

		const radialMatch = /^radial-gradient\((.*)\)$/.exec(backgroundImage);
		if (radialMatch) {
			const parts = radialMatch[1].split(/,(?![^(]*\))/);
			const firstPart = parts[0].trim();
			const hasShape =
				parseLinearGradient(`linear-gradient(${firstPart})`) === null;
			const percentages =
				/^(?:ellipse\s+)?([\d.]+)%\s+([\d.]+)%(?:\s+at\s+(?:center|([+-]?[\d.]+)%\s+([+-]?[\d.]+)%))?$/.exec(
					firstPart,
				);
			// Handle centered default farthest-corner gradients and explicitly sized
			// percentage ellipses (optionally positioned with percentage coordinates).
			if (
				!hasShape ||
				percentages !== null ||
				/^(?:(?:ellipse|circle)(?: farthest-corner)?|farthest-corner)?(?:\s*at (?:center|50% 50%))?$/.test(
					firstPart,
				)
			) {
				const stops = parseLinearGradient(
					`linear-gradient(${parts.slice(hasShape ? 1 : 0).join(',')})`,
				);
				if (stops) {
					const rect = getBackgroundImageRect({
						backgroundPosition,
						backgroundSize,
						positioningArea: boundingRect,
						intrinsicSize: null,
					});
					const circle = hasShape && firstPart.startsWith('circle');
					const centerXFraction =
						percentages?.[3] === undefined ? 0.5 : Number(percentages[3]) / 100;
					const centerYFraction =
						percentages?.[4] === undefined ? 0.5 : Number(percentages[4]) / 100;
					const radiusX = circle
						? Math.hypot(rect.width / 2, rect.height / 2)
						: rect.width *
							(percentages ? Number(percentages[1]) / 100 : Math.SQRT1_2);
					const radiusY = circle
						? radiusX
						: rect.height *
							(percentages ? Number(percentages[2]) / 100 : Math.SQRT1_2);
					if (radiusX > 0 && radiusY > 0) {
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
						const crop = hasValidInverse
							? getNarrowerRect({
									firstRect: positionedRect,
									secondRect: transformDOMRect({
										rect: new DOMRect(
											0,
											0,
											contextToDraw.canvas.width,
											contextToDraw.canvas.height,
										),
										matrix: inverse,
									}),
								})
							: positionedRect;
						if (!(crop.width > 0 && crop.height > 0)) {
							return null;
						}

						const densityX =
							Math.hypot(targetTransform.a, targetTransform.b) || 1;
						const densityY =
							Math.hypot(targetTransform.c, targetTransform.d) || 1;
						const maxExtent = Math.max(
							contextToDraw.canvas.width,
							contextToDraw.canvas.height,
						);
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
						ctx.scale(width / crop.width, height / crop.height);
						const centerX = positionedRect.left + rect.width * centerXFraction;
						const centerY = positionedRect.top + rect.height * centerYFraction;
						ctx.translate(centerX - crop.left, centerY - crop.top);
						ctx.scale(radiusX, radiusY);
						// Canvas radial gradients cannot start below radius 0.
						const colorStops = resolveColorStops(stops.colorStops, radiusX).map(
							(stop) => ({...stop, position: Math.max(0, stop.position)}),
						);
						const {end, toCanvasOffset} = getCanvasGradientRange(colorStops);
						const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, end);
						for (const stop of colorStops)
							gradient.addColorStop(toCanvasOffset(stop.position), stop.color);
						ctx.fillStyle = gradient;
						ctx.fillRect(
							(crop.left - centerX) / radiusX,
							(crop.top - centerY) / radiusY,
							crop.width / radiusX,
							crop.height / radiusY,
						);
						const pattern = contextToDraw.createPattern(canvas, 'no-repeat');
						pattern?.setTransform(
							new DOMMatrix()
								.translate(crop.left, crop.top)
								.scale(crop.width / width, crop.height / height),
						);
						return pattern;
					}
				}
			}
		}

		const gradientInfo = parseLinearGradient(backgroundImage);
		if (gradientInfo) {
			const backgroundImageRect = getBackgroundImageRect({
				backgroundPosition,
				backgroundSize,
				positioningArea: boundingRect,
				intrinsicSize: null,
			});
			const gradient = createCanvasGradient({
				ctx: contextToDraw,
				rect: backgroundImageRect,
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
