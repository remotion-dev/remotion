import {extractFrames} from './extract-frames';
import {
	addFrameToCache,
	aspectRatioCache,
	getAspectRatioFromCache,
	makeFrameDatabaseKey,
	mediaDurationCache,
} from './frame-database';
import {
	ensureSlots,
	fillFrameWhereItFits,
	fillWithCachedFrames,
	getSlotsToExtract,
	WEBCODECS_TIMESCALE,
	type GetTimestampInSeconds,
} from './render-frame-strip';
import {resizeVideoFrame} from './resize-video-frame';

type Canvas = HTMLCanvasElement | OffscreenCanvas;
type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export type RenderFrameStripToCanvasOptions = {
	readonly canvas: Canvas;
	readonly src: string;
	readonly fromSeconds: number;
	readonly toSeconds: number;
	readonly width: number;
	readonly frameHeight: number;
	readonly devicePixelRatio: number;
	readonly horizontalOffset: number;
	readonly signal?: AbortSignal;
	// For a playback rate that changes over time: `fromSeconds` and `toSeconds`
	// are then display times, and this maps a display time to the media time.
	readonly getTimestampInSeconds: GetTimestampInSeconds;
};

const getContext = (canvas: Canvas): Context => {
	const ctx = canvas.getContext('2d');
	if (!ctx) {
		throw new Error('Could not get 2d context');
	}

	return ctx;
};

export const renderFrameStripToCanvas = async ({
	canvas,
	src,
	fromSeconds,
	toSeconds,
	width,
	frameHeight,
	devicePixelRatio,
	horizontalOffset,
	signal,
	getTimestampInSeconds,
}: RenderFrameStripToCanvasOptions): Promise<void> => {
	const drawingWidth = Math.max(1, width);
	const naturalWidth = Math.max(1, Math.ceil(width + horizontalOffset));
	const naturalHeight = Math.max(1, Math.ceil(frameHeight));
	const segmentDuration = toSeconds - fromSeconds;

	canvas.width = naturalWidth;
	canvas.height = naturalHeight;

	if (segmentDuration <= 0 || signal?.aborted) {
		return;
	}

	const ctx = getContext(canvas);
	ctx.clearRect(0, 0, naturalWidth, naturalHeight);
	ctx.setTransform(1, 0, 0, 1, horizontalOffset, 0);

	const filledSlots = new Map<number, number | undefined>();
	let aspectRatio = getAspectRatioFromCache(src);

	if (aspectRatio !== null) {
		ensureSlots({
			filledSlots,
			naturalWidth: drawingWidth,
			fromSeconds,
			toSeconds,
			aspectRatio,
			frameHeight,
		});

		fillWithCachedFrames({
			ctx,
			naturalWidth: drawingWidth,
			filledSlots,
			src,
			segmentDuration,
			fromSeconds,
			devicePixelRatio,
			frameHeight,
			horizontalOffset,
			getTimestampInSeconds,
		});

		if (
			getSlotsToExtract({filledSlots, src, getTimestampInSeconds}).length === 0
		) {
			return;
		}
	}

	await extractFrames({
		src,
		signal,
		timestampsInSeconds: ({track, durationInSeconds}) => {
			aspectRatio = track.width / track.height;
			aspectRatioCache.set(src, aspectRatio);
			if (durationInSeconds !== null) {
				mediaDurationCache.set(src, durationInSeconds);
			}

			ensureSlots({
				filledSlots,
				naturalWidth: drawingWidth,
				fromSeconds,
				toSeconds,
				aspectRatio,
				frameHeight,
			});

			return getSlotsToExtract({
				filledSlots,
				src,
				getTimestampInSeconds,
			}).map((timestamp) => timestamp / WEBCODECS_TIMESCALE);
		},
		onVideoSample: (sample) => {
			let frame: VideoFrame | undefined;
			try {
				frame = sample.toVideoFrame();
				const scale = (frameHeight / frame.displayHeight) * devicePixelRatio;
				const transformed = resizeVideoFrame({frame, scale});

				if (transformed !== frame) {
					frame.close();
				}

				frame = undefined;

				addFrameToCache(
					makeFrameDatabaseKey(src, transformed.timestamp),
					transformed,
				);

				if (aspectRatio === null) {
					throw new Error('Aspect ratio is not set');
				}

				ensureSlots({
					filledSlots,
					naturalWidth: drawingWidth,
					fromSeconds,
					toSeconds,
					aspectRatio,
					frameHeight,
				});

				fillFrameWhereItFits({
					ctx,
					src,
					filledSlots,
					visualizationWidth: drawingWidth,
					frame: transformed,
					segmentDuration,
					fromSeconds,
					devicePixelRatio,
					frameHeight,
					horizontalOffset,
					getTimestampInSeconds,
				});
			} catch (e) {
				if (frame) {
					frame.close();
				}

				throw e;
			} finally {
				sample.close();
			}
		},
	});

	if (signal?.aborted) {
		return;
	}

	fillWithCachedFrames({
		ctx,
		naturalWidth: drawingWidth,
		filledSlots,
		src,
		segmentDuration,
		fromSeconds,
		devicePixelRatio,
		frameHeight,
		horizontalOffset,
		getTimestampInSeconds,
	});
};
