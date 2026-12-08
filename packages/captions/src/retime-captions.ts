import type {Caption} from './caption';

const clampTimestamp = (caption: Caption): Caption => {
	if (caption.timestampMs === null) {
		return caption;
	}

	return {
		...caption,
		timestampMs: Math.min(
			Math.max(caption.timestampMs, caption.startMs),
			caption.endMs,
		),
	};
};

// When a caption carrying `pageBreakAfter` is dropped, the break moves onto
// the last kept caption before it, so downstream pagination (for example
// `createTikTokStyleCaptions`) keeps the same page boundaries.
const preservePageBreak = (kept: Caption[], dropped: Caption) => {
	if (!dropped.pageBreakAfter || kept.length === 0) {
		return;
	}

	kept[kept.length - 1] = {...kept[kept.length - 1], pageBreakAfter: true};
};

const validateCaptions = (captions: Caption[]) => {
	for (const caption of captions) {
		if (caption.startMs < 0 || caption.endMs < 0) {
			throw new Error(
				`Caption times must not be negative, got startMs=${caption.startMs}, endMs=${caption.endMs}`,
			);
		}

		if (caption.endMs < caption.startMs) {
			throw new Error(
				`Caption endMs (${caption.endMs}) must not be before startMs (${caption.startMs})`,
			);
		}
	}
};

export type ShiftCaptionsInput = {
	captions: Caption[];
	offsetMs: number;
};

export type ShiftCaptionsOutput = {
	captions: Caption[];
};

/**
 * Shifts every caption by `offsetMs` (positive or negative), for example to
 * align captions with a `<Sequence>` that starts at an offset. Captions that
 * would end up entirely before zero are dropped; a caption that crosses zero
 * is clamped so it starts at 0. A zero-length caption sitting exactly at 0
 * is kept, so shifting by 0 is a no-op.
 */
export const shiftCaptions = ({
	captions,
	offsetMs,
}: ShiftCaptionsInput): ShiftCaptionsOutput => {
	validateCaptions(captions);

	const shifted: Caption[] = [];

	for (const caption of captions) {
		const rawStart = caption.startMs + offsetMs;
		const rawEnd = caption.endMs + offsetMs;

		// Entirely before zero: ends below 0, or a caption with positive
		// length that ends exactly at 0. A zero-length caption at 0 is kept.
		if (rawEnd < 0 || (rawEnd === 0 && rawStart < 0)) {
			preservePageBreak(shifted, caption);
			continue;
		}

		shifted.push(
			clampTimestamp({
				...caption,
				startMs: Math.max(rawStart, 0),
				endMs: Math.max(rawEnd, 0),
				timestampMs:
					caption.timestampMs === null ? null : caption.timestampMs + offsetMs,
			}),
		);
	}

	return {captions: shifted};
};

export type TrimCaptionsInput = {
	captions: Caption[];
	startMs: number;
	endMs: number;
};

export type TrimCaptionsOutput = {
	captions: Caption[];
};

/**
 * Keeps the part of every caption that overlaps the window
 * [`startMs`, `endMs`), clamps captions at the window boundaries and rebases
 * the result to zero, like `trimBefore` / `trimAfter` on a `<Sequence>`.
 * Captions outside the window are dropped, except a zero-length caption
 * sitting exactly at `startMs`, which is kept.
 */
export const trimCaptions = ({
	captions,
	startMs,
	endMs,
}: TrimCaptionsInput): TrimCaptionsOutput => {
	validateCaptions(captions);

	if (startMs < 0) {
		throw new Error(`startMs must not be negative, got ${startMs}`);
	}

	if (endMs <= startMs) {
		throw new Error(`endMs (${endMs}) must be greater than startMs (${startMs})`);
	}

	const trimmed: Caption[] = [];

	for (const caption of captions) {
		const overlaps = caption.endMs > startMs && caption.startMs < endMs;
		// A zero-length caption exactly at the window start is kept.
		const keepAtWindowStart =
			caption.startMs === caption.endMs && caption.endMs === startMs;

		if (!overlaps && !keepAtWindowStart) {
			preservePageBreak(trimmed, caption);
			continue;
		}

		const clampedStart = Math.max(caption.startMs, startMs);
		const clampedEnd = Math.min(caption.endMs, endMs);

		trimmed.push(
			clampTimestamp({
				...caption,
				// Rebase the window to zero.
				startMs: clampedStart - startMs,
				endMs: clampedEnd - startMs,
				timestampMs:
					caption.timestampMs === null
						? null
						: Math.min(Math.max(caption.timestampMs, clampedStart), clampedEnd) -
							startMs,
			}),
		);
	}

	return {captions: trimmed};
};

export type CutCaptionsInput = {
	captions: Caption[];
	cutStartMs: number;
	cutEndMs: number;
};

export type CutCaptionsOutput = {
	captions: Caption[];
};

/**
 * Removes the segment [`cutStartMs`, `cutEndMs`) and ripples everything after
 * it earlier, like cutting a filler segment out of a timeline. Captions
 * entirely inside the cut are dropped, captions overlapping a cut boundary
 * are clamped to it, and a caption spanning the whole cut is shortened by the
 * cut duration.
 */
export const cutCaptions = ({
	captions,
	cutStartMs,
	cutEndMs,
}: CutCaptionsInput): CutCaptionsOutput => {
	validateCaptions(captions);

	if (cutStartMs < 0) {
		throw new Error(`cutStartMs must not be negative, got ${cutStartMs}`);
	}

	if (cutEndMs <= cutStartMs) {
		throw new Error(
			`cutEndMs (${cutEndMs}) must be greater than cutStartMs (${cutStartMs})`,
		);
	}

	const cutDuration = cutEndMs - cutStartMs;
	const result: Caption[] = [];

	for (const caption of captions) {
		if (caption.endMs <= cutStartMs) {
			// Entirely before the cut: unchanged.
			result.push(caption);
			continue;
		}

		if (caption.startMs >= cutEndMs) {
			// Entirely after the cut: ripple earlier.
			result.push(
				clampTimestamp({
					...caption,
					startMs: caption.startMs - cutDuration,
					endMs: caption.endMs - cutDuration,
					timestampMs:
						caption.timestampMs === null
							? null
							: caption.timestampMs - cutDuration,
				}),
			);
			continue;
		}

		if (caption.startMs >= cutStartMs && caption.endMs <= cutEndMs) {
			// Entirely inside the cut: drop.
			preservePageBreak(result, caption);
			continue;
		}

		if (caption.startMs < cutStartMs && caption.endMs > cutEndMs) {
			// Spans the whole cut: shorten by the cut duration. The caption
			// stays anchored at its start and ends at the rippled position.
			result.push(
				clampTimestamp({
					...caption,
					endMs: caption.endMs - cutDuration,
					timestampMs:
						caption.timestampMs === null
							? null
							: caption.timestampMs >= cutEndMs
								? caption.timestampMs - cutDuration
								: Math.min(caption.timestampMs, cutStartMs),
				}),
			);
			continue;
		}

		if (caption.startMs < cutStartMs) {
			// Overlaps the cut start: clamp the end to the cut start.
			result.push(
				clampTimestamp({
					...caption,
					endMs: cutStartMs,
					timestampMs:
						caption.timestampMs === null
							? null
							: Math.min(caption.timestampMs, cutStartMs),
				}),
			);
			continue;
		}

		// Overlaps the cut end: clamp the start to the cut end, then ripple.
		result.push(
			clampTimestamp({
				...caption,
				startMs: cutStartMs,
				endMs: caption.endMs - cutDuration,
				timestampMs:
					caption.timestampMs === null
						? null
						: Math.max(caption.timestampMs, cutEndMs) - cutDuration,
			}),
		);
	}

	return {captions: result};
};

export type ScaleCaptionSpeedInput = {
	captions: Caption[];
	factor: number;
};

export type ScaleCaptionSpeedOutput = {
	captions: Caption[];
};

/**
 * Scales caption times for a non-1x `playbackRate`: `factor` 2 halves every
 * timestamp, `factor` 0.5 doubles them. Times are rounded to whole
 * milliseconds.
 */
export const scaleCaptionSpeed = ({
	captions,
	factor,
}: ScaleCaptionSpeedInput): ScaleCaptionSpeedOutput => {
	validateCaptions(captions);

	if (!Number.isFinite(factor) || factor <= 0) {
		throw new Error(`factor must be a positive finite number, got ${factor}`);
	}

	const scaled = captions.map((caption) => {
		const startMs = Math.round(caption.startMs / factor);
		const endMs = Math.max(Math.round(caption.endMs / factor), startMs);

		return clampTimestamp({
			...caption,
			startMs,
			endMs,
			timestampMs:
				caption.timestampMs === null
					? null
					: Math.round(caption.timestampMs / factor),
		});
	});

	return {captions: scaled};
};
