import {getSpeedRampPosition} from '../speed-ramp';
import {parseColor} from './parse-color';
import {getWaveformMaxima, getWaveformMaximum} from './waveform-maxima';

const CLIPPING_COLOR = '#FF7F50';
const WAVEFORM_HEIGHT_SCALE = 0.8;
const MIN_VISIBLE_DECIBELS = -37;

export type WaveformVolume = number | readonly number[];

export type WaveformDrawRange = {
	// All positions and durations use the original source's peak index units.
	readonly sourceStart: number;
	readonly sourceDuration: number;
	readonly displayStart: number;
	readonly displayDuration: number;
	readonly loop: boolean;
	// A ramp counts display positions in output frames. The array holds
	// the distance in peaks at each frame, from accumulatePlaybackRates().
	// If an enclosing loop resets the source, a boundary has two endpoints.
	// In that case each segment maps display frames to source frames.
	readonly speedRamp:
		| ArrayLike<number>
		| {
				readonly peaksPerFrame: number;
				readonly segments: readonly {
					readonly from: number;
					readonly end: number;
					readonly source: number;
					readonly rate: number;
				}[];
		  }
		| null;
};

const getVolumeAtBar = ({
	barIndex,
	numBars,
	volume,
}: {
	barIndex: number;
	numBars: number;
	volume: WaveformVolume;
}) => {
	if (typeof volume === 'number') {
		return volume;
	}

	if (volume.length === 0) {
		return 1;
	}

	if (volume.length === 1 || numBars <= 1) {
		return volume[0];
	}

	const volumeIndex = Math.round(
		(barIndex / (numBars - 1)) * (volume.length - 1),
	);
	return volume[volumeIndex] ?? 1;
};

export const drawBars = ({
	canvas,
	color,
	peaks,
	range,
	volume,
	width,
	horizontalOffset,
}: {
	readonly canvas: HTMLCanvasElement | OffscreenCanvas;
	readonly peaks: Float32Array;
	readonly range: WaveformDrawRange;
	readonly color: string;
	readonly volume: WaveformVolume;
	readonly width: number;
	readonly horizontalOffset: number;
}) => {
	const ctx = canvas.getContext('2d');

	if (!ctx) {
		throw new Error('Failed to get canvas context');
	}

	const {height} = canvas;
	const w = canvas.width;

	// Skip drawing when the target canvas has not been laid out yet.
	// `createImageData(0, h)` / `(w, 0)` throws a DOMException, which
	// surfaces in Studio's console for compositions with many audio
	// sequences — some segments are 0 px wide at certain zoom levels.
	if (w === 0 || height === 0 || width <= 0) {
		return;
	}

	ctx.clearRect(0, 0, w, height);

	const [r, g, b, a] = parseColor(color);
	const [cr, cg, cb, ca] = parseColor(CLIPPING_COLOR);

	const imageData = ctx.createImageData(w, height);
	const {data} = imageData;
	const numBars = width;
	const fullScaleHalfBar = (height * WAVEFORM_HEIGHT_SCALE) / 2;
	const maxima = getWaveformMaxima(peaks, null);
	const displayPerPixel = range.displayDuration / width;
	const sourceEnd = range.sourceStart + range.sourceDuration;
	const firstSourcePeak = Math.max(
		0,
		Math.floor(
			range.sourceStart +
				(Number.isFinite(range.sourceStart)
					? Number.EPSILON * Math.max(1, Math.abs(range.sourceStart)) * 4
					: 0),
		),
	);
	const lastSourcePeak = Math.min(
		peaks.length - 1,
		Math.ceil(
			sourceEnd -
				(Number.isFinite(sourceEnd)
					? Number.EPSILON * Math.max(1, Math.abs(sourceEnd)) * 4
					: 0),
		) - 1,
	);
	const loopMaximum =
		range.loop && range.sourceDuration > 0
			? getWaveformMaximum({
					peaks,
					maxima,
					from: range.sourceStart,
					to: range.sourceStart + range.sourceDuration,
				})
			: 0;

	const sample = (from: number, to: number) => {
		// Preserve the original shape when individual peaks are resolved. Fade into
		// maxima over one to two peaks per pixel so zooming has no hard mode switch.
		// With a speed ramp, each column covers a different number of peaks.
		const maximumMix = Math.max(
			0,
			Math.min(1, (range.speedRamp === null ? displayPerPixel : to - from) - 1),
		);
		const maximumWeight = maximumMix * maximumMix * (3 - 2 * maximumMix);
		let peak = 0;
		if (to > from && range.loop && range.sourceDuration > 0) {
			const duration = to - from;
			if (duration >= range.sourceDuration) {
				// A zoomed-out column can cover many repeats. Query the loop once,
				// without allocating or visiting every repeated source segment.
				peak = loopMaximum;
			} else if (maximumWeight > 0) {
				const loopFrom =
					((from % range.sourceDuration) + range.sourceDuration) %
					range.sourceDuration;
				const loopTo = loopFrom + duration;
				peak = getWaveformMaximum({
					peaks,
					maxima,
					from: range.sourceStart + loopFrom,
					to: range.sourceStart + Math.min(range.sourceDuration, loopTo),
				});
				if (loopTo > range.sourceDuration) {
					peak = Math.max(
						peak,
						getWaveformMaximum({
							peaks,
							maxima,
							from: range.sourceStart,
							to: range.sourceStart + loopTo - range.sourceDuration,
						}),
					);
				}
			}
		} else if (!range.loop && maximumWeight > 0) {
			peak = getWaveformMaximum({
				peaks,
				maxima,
				from: range.sourceStart + Math.max(0, from),
				to: range.sourceStart + Math.min(range.sourceDuration, to),
			});
		}

		if (
			maximumWeight < 1 &&
			to > from &&
			(!range.loop ||
				(range.sourceDuration > 0 && to - from < range.sourceDuration))
		) {
			const visibleFrom = range.loop ? from : Math.max(0, from);
			const visibleTo = range.loop ? to : Math.min(range.sourceDuration, to);
			let interpolatedPeak = 0;
			if (visibleTo > visibleFrom) {
				const center = visibleFrom + (visibleTo - visibleFrom) / 2;
				const sourcePosition =
					range.sourceStart +
					(range.loop
						? ((center % range.sourceDuration) + range.sourceDuration) %
							range.sourceDuration
						: center);
				if (
					sourcePosition >= 0 &&
					sourcePosition < peaks.length &&
					firstSourcePeak <= lastSourcePeak
				) {
					// Each stored maximum represents a bucket centered at i + 0.5.
					// Clamp neighbors to this source segment, avoiding unrelated peaks
					// beyond a trim or loop boundary.
					const position = sourcePosition - 0.5;
					const index = Math.floor(position);
					const left =
						peaks[Math.max(firstSourcePeak, Math.min(lastSourcePeak, index))];
					const right =
						peaks[
							Math.max(firstSourcePeak, Math.min(lastSourcePeak, index + 1))
						];
					interpolatedPeak = left + (right - left) * (position - index);
				}
			}

			peak = interpolatedPeak + (peak - interpolatedPeak) * maximumWeight;
		}

		return peak;
	};

	const {speedRamp} = range;
	let firstSegment = 0;
	if (speedRamp && 'segments' in speedRamp && range.displayStart > 0) {
		// A virtualized canvas may start late in a long clip.
		let end = speedRamp.segments.length;
		while (firstSegment < end) {
			const middle = Math.floor((firstSegment + end) / 2);
			if (speedRamp.segments[middle].end <= range.displayStart)
				firstSegment = middle + 1;
			else end = middle;
		}
	}

	for (let x = 0; x < w; x++) {
		// The canvas may start before its fractionally positioned container so its
		// bitmap stays device-pixel aligned. Sample from the exact container origin.
		const barIndex = Math.max(
			0,
			Math.min(
				numBars - Number.EPSILON * Math.max(1, numBars),
				x - horizontalOffset,
			),
		);

		// Sample the exact source-time interval covered by this bitmap column.
		// Rounding the visible source slice and stretching it across the canvas
		// would change this mapping when a clip is trimmed or virtualized.
		const from =
			range.displayStart +
			Math.max(0, Math.min(width, x - horizontalOffset)) * displayPerPixel;
		const to =
			range.displayStart +
			Math.max(0, Math.min(width, x + 1 - horizontalOffset)) * displayPerPixel;
		let peak = 0;
		if (speedRamp === null) {
			peak = sample(from, to);
		} else if ('segments' in speedRamp) {
			const {segments, peaksPerFrame} = speedRamp;
			// A zoomed-out column can contain both sides of a reset, or
			// several passes. Never interpolate across a gap between them.
			while (
				firstSegment < segments.length &&
				segments[firstSegment].end <= from
			) {
				firstSegment++;
			}

			for (
				let i = firstSegment;
				i < segments.length && segments[i].from < to;
				i++
			) {
				const segment = segments[i];
				const start =
					segment.source +
					(Math.max(segment.from, from) - segment.from) * segment.rate;
				const end =
					segment.source +
					(Math.min(segment.end, to) - segment.from) * segment.rate;
				peak = Math.max(
					peak,
					sample(start * peaksPerFrame, end * peaksPerFrame),
				);
			}
		} else {
			peak = sample(
				getSpeedRampPosition({positions: speedRamp, frame: from}),
				getSpeedRampPosition({positions: speedRamp, frame: to}),
			);
		}

		const barVolume = getVolumeAtBar({barIndex, numBars, volume});
		const scaledPeak = peak * barVolume;
		const decibelPeak =
			scaledPeak <= 0 ? MIN_VISIBLE_DECIBELS : 20 * Math.log10(scaledPeak);
		const visualPeak = Math.max(
			0,
			(decibelPeak - MIN_VISIBLE_DECIBELS) / -MIN_VISIBLE_DECIBELS,
		);
		const halfBar = Math.max(
			0,
			Math.min(height / 2, visualPeak * fullScaleHalfBar),
		);
		if (halfBar === 0) continue;

		const mid = height / 2;
		const barY = Math.round(mid - halfBar);
		const barEnd = Math.round(mid + halfBar);
		const isClipping = scaledPeak > 1;
		// Color the overflow above full scale, keeping tiny overshoots visible.
		const clipTopEnd = isClipping
			? Math.min(Math.max(barY + 2, Math.round(mid - fullScaleHalfBar)), barEnd)
			: barY;
		const clipBotStart = isClipping
			? Math.max(Math.min(barEnd - 2, Math.round(mid + fullScaleHalfBar)), barY)
			: barEnd;

		for (let y = barY; y < clipTopEnd; y++) {
			const idx = (y * w + x) * 4;
			data[idx] = cr;
			data[idx + 1] = cg;
			data[idx + 2] = cb;
			data[idx + 3] = ca;
		}

		for (let y = clipTopEnd; y < clipBotStart; y++) {
			const idx = (y * w + x) * 4;
			data[idx] = r;
			data[idx + 1] = g;
			data[idx + 2] = b;
			data[idx + 3] = a;
		}

		for (let y = clipBotStart; y < barEnd; y++) {
			const idx = (y * w + x) * 4;
			data[idx] = cr;
			data[idx + 1] = cg;
			data[idx + 2] = cb;
			data[idx + 3] = ca;
		}
	}

	ctx.putImageData(imageData, 0, 0);
};
