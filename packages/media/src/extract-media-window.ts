import type {MediaTiming} from './media-timing';
import {extractFrameViaBroadcastChannel} from './video-extraction/extract-frame-via-broadcast-channel';

// Resolve callbacks in the worker which owns the React tree. Only the source
// timestamp and the length of its audio window cross the broadcast channel.
export const extractMediaWindow = async ({
	timing,
	outputFrame,
	...request
}: Omit<
	Parameters<typeof extractFrameViaBroadcastChannel>[0],
	'timeInSeconds' | 'playbackRate' | 'durationInSeconds'
> & {
	timing: MediaTiming;
	outputFrame: number;
}) => {
	let mediaDuration: number | null = null;
	if (timing.needsDuration) {
		using lease = request.mediaCache.sinkManager.acquireSink({
			src: request.src,
			logLevel: request.logLevel,
			credentials: request.credentials,
			requestInit: request.requestInit,
			maxCacheSize: request.maxCacheSize,
		});
		const sink = await lease.sink;
		if (sink.formatDetectionError) throw sink.formatDetectionError;
		mediaDuration = await sink.getDuration();
		if (mediaDuration === null)
			throw new Error(`Cannot determine the loop duration of ${request.src}.`);
	}

	const length = Math.max(
		0,
		Math.min(1, timing.durationInFrames - outputFrame),
	);
	const window = timing.getWindow(outputFrame, length || 1, mediaDuration);
	const result = await extractFrameViaBroadcastChannel({
		...request,
		timeInSeconds: window.position / timing.fps,
		durationInSeconds: length / timing.fps,
		playbackRate: window.playbackRate,
	});
	return {result, window};
};
