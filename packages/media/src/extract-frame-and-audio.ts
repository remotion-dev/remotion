import type {LogLevel} from 'remotion';
import {extractAudio} from './audio-extraction/extract-audio';
import type {MediaCache} from './caches';
import {isNetworkError} from './is-type-of-error';
import type {MediaRequestInit} from './request-init';
import {extractFrame} from './video-extraction/extract-frame';
import type {ExtractFrameViaBroadcastChannelResult} from './video-extraction/extract-frame-via-broadcast-channel';
import {rotateFrame} from './video-extraction/rotate-frame';

type ExtractOptions = {
	sampleRate: number;
	src: string;
	timeInSeconds: number;
	logLevel: LogLevel;
	durationInSeconds: number;
	playbackRate: number;
	includeAudio: boolean;
	includeVideo: boolean;
	allowVideoFrame: boolean;
	loop: boolean;
	audioStreamIndex: number | null;
	trimAfter: number | undefined;
	trimBefore: number | undefined;
	fps: number;
	maxCacheSize: number;
	credentials: RequestCredentials | undefined;
	requestInit?: MediaRequestInit;
	mediaCache: MediaCache;
};

/* eslint-disable no-redeclare */
export function extractFrameAndAudio(
	options: ExtractOptions & {allowVideoFrame: false},
): Promise<ExtractFrameViaBroadcastChannelResult<ImageBitmap>>;
export function extractFrameAndAudio(
	options: ExtractOptions,
): Promise<ExtractFrameViaBroadcastChannelResult>;
export async function extractFrameAndAudio({
	sampleRate,
	src,
	timeInSeconds,
	logLevel,
	durationInSeconds,
	playbackRate,
	includeAudio,
	includeVideo,
	allowVideoFrame,
	loop,
	audioStreamIndex,
	trimAfter,
	trimBefore,
	fps,
	maxCacheSize,
	credentials,
	requestInit,
	mediaCache,
}: ExtractOptions): Promise<ExtractFrameViaBroadcastChannelResult> {
	/* eslint-enable no-redeclare */
	let extractedFrame: VideoFrame | null = null;
	try {
		using lease =
			includeVideo || includeAudio
				? mediaCache.sinkManager.acquireSink({
						src,
						logLevel,
						credentials,
						requestInit,
						maxCacheSize,
					})
				: null;
		if (lease) {
			const sink = await lease.sink;
			// Handle format detection before extraction, including duration reads for loops.
			if (sink.formatDetectionError) {
				return {
					type: isNetworkError(sink.formatDetectionError)
						? 'network-error'
						: 'unknown-container-format',
					error: sink.formatDetectionError,
				};
			}
		}

		const [videoResult, audioResult] = await Promise.allSettled([
			includeVideo
				? extractFrame({
						src,
						timeInSeconds,
						logLevel,
						loop,
						trimAfter,
						playbackRate: 1,
						trimBefore,
						fps,
						maxCacheSize,
						credentials,
						requestInit,
						mediaCache,
					})
				: null,
			includeAudio
				? extractAudio({
						sampleRate,
						src,
						sourceTimeInSeconds: timeInSeconds,
						durationInSeconds,
						logLevel,
						loop,
						playbackRate,
						audioStreamIndex,
						trimAfter,
						fps,
						trimBefore,
						maxCacheSize,
						credentials,
						requestInit,
						mediaCache,
					})
				: null,
		]);

		// Wait for both branches before releasing a frame: audio can reject
		// while video extraction is still producing its owned VideoFrame.
		if (videoResult.status === 'rejected') {
			throw videoResult.reason;
		}

		const video = videoResult.value;
		extractedFrame = video?.type === 'success' ? video.frame : null;
		if (audioResult.status === 'rejected') {
			throw audioResult.reason;
		}

		const audio = audioResult.value;

		if (video?.type === 'cannot-decode') {
			return {
				type: 'cannot-decode',
				error: video.error,
				durationInSeconds: video.durationInSeconds,
			};
		}

		if (video?.type === 'cannot-decode-prores') {
			return {
				type: 'cannot-decode-prores',
				durationInSeconds: video.durationInSeconds,
			};
		}

		if (video?.type === 'unknown-container-format') {
			return {type: 'unknown-container-format', error: null};
		}

		if (video?.type === 'cannot-decode-alpha') {
			return {
				type: 'cannot-decode-alpha',
				durationInSeconds: video.durationInSeconds,
			};
		}

		if (video?.type === 'network-error') {
			return {type: 'network-error', error: null};
		}

		if (audio === 'unknown-container-format') {
			return {type: 'unknown-container-format', error: null};
		}

		if (audio === 'network-error') {
			return {type: 'network-error', error: null};
		}

		if (audio === 'cannot-decode') {
			return {
				type: 'cannot-decode',
				error: new Error(
					`The ${audioStreamIndex === null ? 'automatically selected audio track' : `audio track at index ${audioStreamIndex}`} in ${src} could not be decoded by the browser.`,
				),
				durationInSeconds:
					video?.type === 'success' ? video.durationInSeconds : null,
			};
		}

		let frame: VideoFrame | ImageBitmap | null = null;
		if (video?.frame) {
			const {visibleRect, displayWidth, displayHeight} = video.frame;
			// Chromium scales anamorphic video differently when drawing a VideoFrame
			// directly and when drawing the ImageBitmap sent to other render tabs.
			if (
				allowVideoFrame &&
				video.rotation === 0 &&
				!video.flip &&
				visibleRect?.width === displayWidth &&
				visibleRect.height === displayHeight
			) {
				// The renderer now owns this handle and closes it after drawing or cancellation.
				frame = video.frame;
				extractedFrame = null;
			} else {
				frame = await rotateFrame({
					frame: video.frame,
					rotation: video.rotation,
					flip: video.flip,
				});
			}
		}

		return {
			type: 'success',
			frame,
			audio: audio?.data ?? null,
			durationInSeconds:
				audio?.durationInSeconds ?? video?.durationInSeconds ?? null,
		};
	} catch (err) {
		const error = err as Error;
		if (isNetworkError(error)) {
			return {type: 'network-error', error};
		}

		throw err;
	} finally {
		extractedFrame?.close();
	}
}
