import {snapCanvasPositionToDevicePixel} from './device-pixel-alignment';
import {
	frameDatabase,
	getFrameDatabaseKeyPrefix,
	makeFrameDatabaseKey,
	mediaDurationCache,
	type VideoFrameAndLastUsed,
} from './frame-database';

export const WEBCODECS_TIMESCALE = 1_000_000;
export const MAX_TIME_DEVIATION = WEBCODECS_TIMESCALE * 0.05;

// How far a frame is from the frame that is shown at a slot, 0 if it is shown.
// The duration makes this work for low and variable frame rate videos.
// Like extractFrames(), the last frame is shown after the end of the media.
export const getFrameDistance = ({
	src,
	frameTimestamp,
	frameDuration,
	slot,
}: {
	src: string;
	frameTimestamp: number;
	frameDuration: number | null;
	slot: number;
}) => {
	const mediaDuration = mediaDurationCache.get(src);
	const timestamp =
		mediaDuration === undefined
			? slot
			: Math.min(slot, mediaDuration * WEBCODECS_TIMESCALE - 1);
	if (
		frameTimestamp <= timestamp &&
		timestamp < frameTimestamp + (frameDuration ?? 0)
	) {
		return 0;
	}

	return Math.abs(frameTimestamp - timestamp);
};

const getFilledDistance = ({
	src,
	filled,
	slot,
}: {
	src: string;
	filled: number | undefined;
	slot: number;
}) => {
	if (filled === undefined) {
		return Infinity;
	}

	return getFrameDistance({
		src,
		frameTimestamp: filled,
		frameDuration:
			frameDatabase.get(makeFrameDatabaseKey(src, filled))?.frame.duration ??
			null,
		slot,
	});
};

// A frame that is closer to a slot than to the neighboring slots is a good
// enough thumbnail for it, so zooming out reuses the frames of a closer zoom.
export const getSlotTolerance = (slots: number[]) => {
	if (slots.length < 2) {
		return MAX_TIME_DEVIATION;
	}

	const [first, second] = [...slots].sort((a, b) => a - b);
	return Math.max(MAX_TIME_DEVIATION, (second - first) / 2);
};

export const getCachedFrames = ({
	src,
	height,
}: {
	src: string;
	height: number | null;
}) => {
	const prefix = getFrameDatabaseKeyPrefix(src);
	const frames: VideoFrameAndLastUsed[] = [];
	for (const [key, entry] of frameDatabase) {
		if (
			key.startsWith(prefix) &&
			(height === null || entry.frame.displayHeight === height)
		) {
			frames.push(entry);
		}
	}

	return frames;
};

export const findBestCachedFrame = ({
	src,
	frames,
	timestamp,
}: {
	src: string;
	frames: VideoFrameAndLastUsed[];
	timestamp: number;
}) => {
	let best: VideoFrameAndLastUsed | null = null;
	let distance = Infinity;
	for (const candidate of frames) {
		const candidateDistance = getFrameDistance({
			src,
			frameTimestamp: candidate.frame.timestamp,
			frameDuration: candidate.frame.duration,
			slot: timestamp,
		});
		if (candidateDistance < distance) {
			best = candidate;
			distance = candidateDistance;
			if (distance === 0) {
				break;
			}
		}
	}

	return {entry: best, distance};
};

// Maps display time to media time. Slots are spaced evenly on the display, so
// if the playback rate changes over time, a slot is not the timestamp of the
// frame it shows. `null` if both advance equally.
export type GetTimestampInSeconds =
	| ((displayTimeInSeconds: number) => number)
	| null;

const getSlotTimestamp = (
	slot: number,
	getTimestampInSeconds: GetTimestampInSeconds,
) => {
	if (getTimestampInSeconds === null) {
		return slot;
	}

	return Math.max(
		0,
		Math.round(
			getTimestampInSeconds(slot / WEBCODECS_TIMESCALE) * WEBCODECS_TIMESCALE,
		),
	);
};

// Timestamps of slots that are filled with a frame that is too far away, for
// example after zooming in, or not filled at all.
export const getSlotsToExtract = ({
	filledSlots,
	src,
	getTimestampInSeconds,
}: {
	filledSlots: Map<number, number | undefined>;
	src: string;
	getTimestampInSeconds: GetTimestampInSeconds;
}) => {
	const slots = Array.from(filledSlots.keys());
	if (getTimestampInSeconds === null) {
		const tolerance = getSlotTolerance(slots);
		return slots.filter(
			(slot) =>
				getFilledDistance({src, filled: filledSlots.get(slot), slot}) >
				tolerance,
		);
	}

	// The neighboring slots are not equally far away in the media everywhere,
	// and slow sections show the same frame in multiple slots.
	const [first, second] = [...slots].sort((a, b) => a - b);
	const halfSlot = slots.length < 2 ? 0 : (second - first) / 2;
	const timestamps = new Set<number>();
	for (const slot of slots) {
		const timestamp = getSlotTimestamp(slot, getTimestampInSeconds);
		const distanceToNeighbor = Math.min(
			Math.abs(
				timestamp - getSlotTimestamp(slot - halfSlot, getTimestampInSeconds),
			),
			Math.abs(
				getSlotTimestamp(slot + halfSlot, getTimestampInSeconds) - timestamp,
			),
		);
		if (
			getFilledDistance({
				src,
				filled: filledSlots.get(slot),
				slot: timestamp,
			}) > Math.max(MAX_TIME_DEVIATION, distanceToNeighbor)
		) {
			timestamps.add(timestamp);
		}
	}

	return Array.from(timestamps);
};

export const getDurationOfOneFrame = ({
	visualizationWidth,
	aspectRatio,
	segmentDuration,
	frameHeight,
}: {
	visualizationWidth: number;
	aspectRatio: number;
	segmentDuration: number;
	frameHeight: number;
}) => {
	const framesFitInWidthUnrounded =
		visualizationWidth / (frameHeight * aspectRatio);
	return (segmentDuration / framesFitInWidthUnrounded) * WEBCODECS_TIMESCALE;
};

const fixRounding = (value: number) => {
	if (value % 1 >= 0.49999999) {
		return Math.ceil(value);
	}

	return Math.floor(value);
};

export const calculateTimestampSlots = ({
	visualizationWidth,
	fromSeconds,
	segmentDuration,
	aspectRatio,
	frameHeight,
}: {
	visualizationWidth: number;
	fromSeconds: number;
	segmentDuration: number;
	aspectRatio: number;
	frameHeight: number;
}) => {
	const framesFitInWidthUnrounded =
		visualizationWidth / (frameHeight * aspectRatio);
	const framesFitInWidth = Math.ceil(framesFitInWidthUnrounded);
	const durationOfOneFrame = getDurationOfOneFrame({
		visualizationWidth,
		aspectRatio,
		segmentDuration,
		frameHeight,
	});

	const timestampTargets: number[] = [];
	for (let i = 0; i < framesFitInWidth + 1; i++) {
		const target =
			fromSeconds * WEBCODECS_TIMESCALE + durationOfOneFrame * (i + 0.5);
		const snappedToDuration =
			(Math.round(fixRounding(target / durationOfOneFrame)) - 1) *
			durationOfOneFrame;

		timestampTargets.push(snappedToDuration);
	}

	return timestampTargets;
};

export const ensureSlots = ({
	filledSlots,
	naturalWidth,
	fromSeconds,
	toSeconds,
	aspectRatio,
	frameHeight,
}: {
	filledSlots: Map<number, number | undefined>;
	naturalWidth: number;
	fromSeconds: number;
	toSeconds: number;
	aspectRatio: number;
	frameHeight: number;
}) => {
	const segmentDuration = toSeconds - fromSeconds;

	const timestampTargets = calculateTimestampSlots({
		visualizationWidth: naturalWidth,
		fromSeconds,
		segmentDuration,
		aspectRatio,
		frameHeight,
	});

	for (const timestamp of timestampTargets) {
		if (!filledSlots.has(timestamp)) {
			filledSlots.set(timestamp, undefined);
		}
	}
};

export const drawSlot = ({
	frame,
	ctx,
	filledSlots,
	visualizationWidth,
	timestamp,
	segmentDuration,
	fromSeconds,
	devicePixelRatio,
	frameHeight,
	horizontalOffset,
	aspectRatio = null,
	clearBeforeDraw = false,
}: {
	frame: VideoFrame;
	ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
	filledSlots: Map<number, number | undefined>;
	visualizationWidth: number;
	timestamp: number;
	segmentDuration: number;
	fromSeconds: number;
	devicePixelRatio: number;
	frameHeight: number;
	horizontalOffset: number;
	aspectRatio?: number | null;
	clearBeforeDraw?: boolean;
}) => {
	const durationOfOneFrame = getDurationOfOneFrame({
		visualizationWidth,
		aspectRatio: aspectRatio ?? frame.displayWidth / frame.displayHeight,
		segmentDuration,
		frameHeight,
	});

	const relativeTimestamp = timestamp - fromSeconds * WEBCODECS_TIMESCALE;
	const frameIndex = relativeTimestamp / durationOfOneFrame;
	const thumbnailWidth =
		aspectRatio === null
			? frame.displayWidth / devicePixelRatio
			: (frame.displayHeight * aspectRatio) / devicePixelRatio;
	const idealLeft = frameIndex * thumbnailWidth;
	const idealRight = idealLeft + thumbnailWidth;
	// When the canvas is aligned to the device-pixel grid, use the same absolute
	// grid for both edges so adjacent thumbnails neither shimmer nor leave seams.
	const left = snapCanvasPositionToDevicePixel({
		horizontalOffset,
		position: idealLeft,
	});
	const right = snapCanvasPositionToDevicePixel({
		horizontalOffset,
		position: idealRight,
	});

	if (clearBeforeDraw) {
		ctx.clearRect(
			left,
			0,
			right - left,
			frame.displayHeight / devicePixelRatio,
		);
	}

	ctx.drawImage(
		frame,
		left,
		0,
		right - left,
		frame.displayHeight / devicePixelRatio,
	);
	filledSlots.set(timestamp, frame.timestamp);
};

export const fillWithCachedFrames = ({
	ctx,
	naturalWidth,
	filledSlots,
	src,
	segmentDuration,
	fromSeconds,
	devicePixelRatio,
	frameHeight,
	horizontalOffset,
	getTimestampInSeconds,
}: {
	ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
	naturalWidth: number;
	filledSlots: Map<number, number | undefined>;
	src: string;
	segmentDuration: number;
	fromSeconds: number;
	devicePixelRatio: number;
	frameHeight: number;
	horizontalOffset: number;
	getTimestampInSeconds: GetTimestampInSeconds;
}) => {
	let candidates: NonNullable<ReturnType<typeof frameDatabase.get>>[] | null =
		null;
	const targets = Array.from(filledSlots.keys());

	for (const slot of targets) {
		const timestamp = getSlotTimestamp(slot, getTimestampInSeconds);
		const filledDistance = getFilledDistance({
			src,
			filled: filledSlots.get(slot),
			slot: timestamp,
		});
		// A frame covering this slot cannot be improved by another cached frame.
		if (filledDistance === 0) {
			continue;
		}

		if (candidates === null) {
			candidates = getCachedFrames({src, height: null});
		}

		const {entry: best, distance: bestDistance} = findBestCachedFrame({
			src,
			frames: candidates,
			timestamp,
		});

		if (!best) {
			continue;
		}

		if (filledDistance <= bestDistance) {
			continue;
		}

		best.lastUsed = Date.now();

		drawSlot({
			ctx,
			frame: best.frame,
			filledSlots,
			visualizationWidth: naturalWidth,
			timestamp: slot,
			segmentDuration,
			fromSeconds,
			devicePixelRatio,
			frameHeight,
			horizontalOffset,
		});
	}
};

export const fillFrameWhereItFits = ({
	frame,
	src,
	filledSlots,
	ctx,
	visualizationWidth,
	segmentDuration,
	fromSeconds,
	devicePixelRatio,
	frameHeight,
	horizontalOffset,
	getTimestampInSeconds,
}: {
	frame: VideoFrame;
	src: string;
	filledSlots: Map<number, number | undefined>;
	ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
	visualizationWidth: number;
	segmentDuration: number;
	fromSeconds: number;
	devicePixelRatio: number;
	frameHeight: number;
	horizontalOffset: number;
	getTimestampInSeconds: GetTimestampInSeconds;
}) => {
	const slots = Array.from(filledSlots.keys());

	for (const slot of slots) {
		const timestamp = getSlotTimestamp(slot, getTimestampInSeconds);
		const distance = getFrameDistance({
			src,
			frameTimestamp: frame.timestamp,
			frameDuration: frame.duration,
			slot: timestamp,
		});
		if (distance > MAX_TIME_DEVIATION) {
			continue;
		}

		if (
			getFilledDistance({
				src,
				filled: filledSlots.get(slot),
				slot: timestamp,
			}) <= distance
		) {
			continue;
		}

		drawSlot({
			ctx,
			frame,
			filledSlots,
			visualizationWidth,
			timestamp: slot,
			segmentDuration,
			fromSeconds,
			devicePixelRatio,
			frameHeight,
			horizontalOffset,
		});
	}
};
