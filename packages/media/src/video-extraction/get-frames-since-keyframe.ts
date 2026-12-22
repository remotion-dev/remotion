import type {
	InputAudioTrack,
	InputFormat,
	Source,
	SourceRequest,
} from 'mediabunny';
import {
	ALL_FORMATS,
	AudioSampleSink,
	CustomPathedSource,
	EncodedPacketSink,
	Input,
	MATROSKA,
	UrlSource,
	VideoSampleSink,
	WEBM,
} from 'mediabunny';
import type {LogLevel} from 'remotion';
import {Internals} from 'remotion';
import {canBrowserUseWebGl2} from '../browser-can-use-webgl2';
import {getDurationOrCompute} from '../get-duration-or-compute';
import {resolveAudioTrack} from '../helpers/resolve-audio-track';
import {isNetworkError} from '../is-type-of-error';
import {
	getMaxSourceCacheSize,
	getMaxSourceCacheSizeFromBudget,
} from '../max-cache-size';
import {makeOfflineMediaFetch} from '../offline-media-fetch';
import type {MediaRequestInit} from '../request-init';
import {normalizeMediaHeaders, resolveRequestInit} from '../request-init';
import {rememberActualMatroskaTimestamps} from './remember-actual-matroska-timestamps';

type VideoSinks = {
	sampleSink: VideoSampleSink;
	isProRes: boolean;
	packetSink: EncodedPacketSink;
	timeResolution: number;
};

type AudioSinks = {
	sampleSink: AudioSampleSink;
	sampleRate: number;
	numberOfChannels: number;
};

export type AudioSinkResult =
	| AudioSinks
	| 'no-audio-track'
	| 'cannot-decode-audio'
	| 'unknown-container-format'
	| 'network-error';
export type VideoSinkResult =
	| VideoSinks
	| 'no-video-track'
	| 'cannot-decode'
	| 'cannot-decode-prores'
	| 'cannot-decode-alpha'
	| 'unknown-container-format'
	| 'network-error';

export const makeSinks = ({
	src,
	maxCacheSize,
	logLevel,
	credentials,
	requestInit,
	onOfflineWait,
	onReadCacheBytesChanged,
}: {
	src: string;
	maxCacheSize: number;
	logLevel: LogLevel;
	credentials: RequestCredentials | undefined;
	requestInit: MediaRequestInit | undefined;
	onOfflineWait: ((waiting: boolean) => void) | null;
	onReadCacheBytesChanged: ((change: number) => void) | null;
}) => {
	const resolvedRequestInit = resolveRequestInit({credentials, requestInit});
	const recovery = makeOfflineMediaFetch(onOfflineWait);

	const windowLimit = getMaxSourceCacheSize(logLevel);

	// A blob URL can be an HLS playlist with remote segments. Apply the smaller
	// web render budget only to the blob. If a segment server ignores Range,
	// Mediabunny cannot reread evicted bytes when the video loops or seeks.
	const rootLimit = src.startsWith('blob:')
		? Math.min(windowLimit, getMaxSourceCacheSizeFromBudget(maxCacheSize))
		: windowLimit;
	const getSourceLimit = (isRoot: boolean) =>
		isRoot ? rootLimit : windowLimit;

	const makeUrlSource = ({path, isRoot}: SourceRequest) => {
		let init = resolvedRequestInit;
		if (!isRoot && init?.headers) {
			// UrlSource normally strips the root byte range from HLS requests.
			init = {
				...init,
				headers: normalizeMediaHeaders(init.headers)?.filter(
					([name]) => name !== 'range',
				),
			};
		}

		return new UrlSource(path, {
			fetchFn: recovery.fetchFn,
			handleUnhandledError: (error) => {
				Internals.Log.warn(
					{logLevel, tag: '@remotion/media'},
					`A speculative fetch for "${src}" failed:`,
					error,
				);
			},
			maxCacheSize: getSourceLimit(isRoot),
			requestInit: init,
		});
	};

	// UrlSource would pass the root's cache limit to every HLS segment.
	const input = new Input({
		formats: ALL_FORMATS,
		source:
			rootLimit < windowLimit
				? new CustomPathedSource(src, makeUrlSource)
				: makeUrlSource({path: src, isRoot: true}),
	});
	let readCacheBytes = 0;
	let disposed = false;
	if (onReadCacheBytesChanged) {
		const adjust = (change: number) => {
			if (!disposed) {
				readCacheBytes += change;
				onReadCacheBytesChanged(change);
			}
		};

		// Mediabunny owns the read cache. Bound the estimate for each resource by
		// its existing limit and observe child sources as they load, including HLS.
		const observed = new WeakSet<Source>();
		const released = new FinalizationRegistry<{bytes: number}>(({bytes}) => {
			adjust(-bytes);
		});
		input.on('source', ({source, isRoot}) => {
			if (observed.has(source)) {
				return;
			}

			observed.add(source);
			const limit = getSourceLimit(isRoot);
			const estimate = {bytes: 0};
			released.register(source, estimate);
			source.on('read', ({start, end}) => {
				const next = Math.min(limit, estimate.bytes + end - start);
				const change = next - estimate.bytes;
				if (change > 0) {
					estimate.bytes = next;
					adjust(change);
				}
			});
		});
	}

	const releaseSinks: (() => void)[] = [];
	const getSinks = async () => {
		let format: InputFormat | null = null;
		let formatDetectionError: Error | null = null;
		try {
			format = await input.getFormat();
		} catch (error) {
			formatDetectionError = error as Error;
		}

		const isNetworkFailure =
			formatDetectionError !== null && isNetworkError(formatDetectionError);
		const isMatroska = format === MATROSKA || format === WEBM;

		const getVideoSinks = async (): Promise<VideoSinkResult> => {
			if (isNetworkFailure) {
				return 'network-error';
			}

			if (format === null) {
				return 'unknown-container-format';
			}

			const videoTrack = await input.getPrimaryVideoTrack();
			if (!videoTrack) {
				return 'no-video-track';
			}

			if (await videoTrack.isLive()) {
				throw new Error(
					'Live streams are not currently supported by Remotion. Sorry! Source: ' +
						src,
				);
			}

			if (await videoTrack.isRelativeToUnixEpoch()) {
				throw new Error(
					'Streams with UNIX timestamps are not currently supported by Remotion. Sorry! Source: ' +
						src,
				);
			}

			const canDecode = await videoTrack.canDecode();

			if (!canDecode) {
				if (videoTrack.codec === 'prores') {
					return 'cannot-decode-prores';
				}

				return 'cannot-decode';
			}

			const sampleSink = new VideoSampleSink(videoTrack);
			const packetSink = new EncodedPacketSink(videoTrack);
			releaseSinks.push(
				Internals.registerMediabunnySink(input),
				Internals.registerMediabunnySink(input),
			);

			// Try to get the keypacket at the requested timestamp.
			// If it returns null (timestamp is before the first keypacket), fall back to the first packet.
			// This matches mediabunny's internal behavior and handles videos that don't start at timestamp 0.
			const startPacket = await packetSink.getFirstPacket({
				verifyKeyPackets: true,
			});

			const hasAlpha = startPacket?.sideData.alpha;
			if (hasAlpha && !canBrowserUseWebGl2()) {
				Internals.Log.warn(
					{logLevel, tag: '@remotion/media'},
					`WebGL2 is not available, using the non-fast CPU path to decode alpha for ${src}.`,
				);
			}

			return {
				sampleSink,
				isProRes: (await videoTrack.getCodec()) === 'prores',
				packetSink,
				timeResolution: await videoTrack.getTimeResolution(),
			};
		};

		let videoSinksPromise: Promise<VideoSinkResult> | null = null;
		const getVideoSinksPromise = () => {
			if (videoSinksPromise) {
				return videoSinksPromise;
			}

			videoSinksPromise = getVideoSinks();
			return videoSinksPromise;
		};

		const audioSinksPromise: Partial<
			Record<number | 'default', Promise<AudioSinkResult>>
		> = {};

		const createAudioSinks = async (
			audioTrack: InputAudioTrack,
		): Promise<AudioSinkResult> => {
			const canDecode = await audioTrack.canDecode();

			if (!canDecode) {
				return 'cannot-decode-audio';
			}

			const sampleSink = new AudioSampleSink(audioTrack);
			releaseSinks.push(Internals.registerMediabunnySink(input));
			return {
				sampleSink,
				sampleRate: await audioTrack.getSampleRate(),
				numberOfChannels: await audioTrack.getNumberOfChannels(),
			};
		};

		const getAudioSinks = async (
			index: number | null,
		): Promise<AudioSinkResult> => {
			if (isNetworkFailure) {
				return 'network-error';
			}

			if (format === null) {
				return 'unknown-container-format';
			}

			const [videoTrack, audioTracks] = await Promise.all([
				input.getPrimaryVideoTrack(),
				input.getAudioTracks(),
			]);

			const audioTrack = await resolveAudioTrack({
				videoTrack,
				audioTracks,
				audioStreamIndex: index,
			});

			if (!audioTrack) {
				return 'no-audio-track';
			}

			if (index === null) {
				const resolvedIndex = audioTracks.indexOf(audioTrack);
				audioSinksPromise[resolvedIndex] ??= createAudioSinks(audioTrack);
				return audioSinksPromise[resolvedIndex];
			}

			return createAudioSinks(audioTrack);
		};

		const getAudioSinksPromise = (index: number | null) => {
			const keyIndex = index ?? 'default';
			if (audioSinksPromise[keyIndex]) {
				return audioSinksPromise[keyIndex];
			}

			audioSinksPromise[keyIndex] = getAudioSinks(index);
			return audioSinksPromise[keyIndex];
		};

		return {
			formatDetectionError,
			getVideo: () => getVideoSinksPromise(),
			getAudio: (index: number | null) => getAudioSinksPromise(index),
			actualMatroskaTimestamps: rememberActualMatroskaTimestamps(isMatroska),
			isMatroska,
			getDuration: () => {
				return getDurationOrCompute(input);
			},
		};
	};

	return {
		promise: getSinks(),
		dispose: () => {
			if (disposed) {
				return;
			}

			disposed = true;
			onReadCacheBytesChanged?.(-readCacheBytes);

			recovery.dispose();
			Internals.disposeMediabunnyInput(input, logLevel, '@remotion/media');
			for (const release of releaseSinks) {
				release();
			}

			releaseSinks.length = 0;
		},
	};
};

export type GetSink = Awaited<ReturnType<typeof makeSinks>['promise']>;
