import type React from 'react';
import {useContext, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
	Html5Audio,
	Internals,
	random,
	useCurrentFrame,
	useDelayRender,
	useRemotionEnvironment,
} from 'remotion';
import {useMaxMediaCacheSize, useRenderMediaCache} from '../caches';
import {applyVolume} from '../convert-audiodata/apply-volume';
import {frameForVolumeProp} from '../looped-frame';
import {callOnErrorAndResolve} from '../on-error';
import {extractFrameViaBroadcastChannel} from '../video-extraction/extract-frame-via-broadcast-channel';
import type {AudioProps} from './props';

export const AudioForRendering: React.FC<AudioProps> = ({
	volume: volumeProp,
	playbackRate,
	src,
	muted,
	loopVolumeCurveBehavior,
	delayRenderRetries,
	delayRenderTimeoutInMilliseconds,
	logLevel: overriddenLogLevel,
	loop,
	fallbackHtml5AudioProps,
	audioStreamIndex,
	showInTimeline,
	style,
	name,
	disallowFallbackToHtml5Audio,
	toneFrequency,
	preservePitch,
	trimAfter,
	trimBefore,
	onError,
	credentials,
	requestInit,
}) => {
	const audioContext = useContext(Internals.SharedAudioContext);
	const sampleRate = audioContext?.sampleRate ?? 48000;
	const defaultLogLevel = Internals.useLogLevel();
	const logLevel = overriddenLogLevel ?? defaultLogLevel;
	const frame = useCurrentFrame();
	const absoluteFrame = Internals.useTimelinePosition();

	const videoConfig = Internals.useUnsafeVideoConfig();
	const {registerRenderAsset, unregisterRenderAsset} = useContext(
		Internals.RenderAssetManager,
	);
	const startsAt = Internals.useMediaStartsAt();

	const environment = useRemotionEnvironment();

	if (!videoConfig) {
		throw new Error('No video config found');
	}

	if (!src) {
		throw new TypeError('No `src` was passed to <Audio>.');
	}

	const {fps} = videoConfig;

	const {delayRender, continueRender, cancelRender} = useDelayRender();
	const [replaceWithHtml5Audio, setReplaceWithHtml5Audio] = useState(false);
	const [initialRequestInit] = useState(requestInit);

	const sequenceContext = useContext(Internals.SequenceContext);
	const sequencePlaybackRate = sequenceContext?.playbackRate ?? 1;
	const startInVideo = sequenceContext
		? sequenceContext.cumulatedFrom + sequenceContext.relativeFrom
		: 0;

	// Generate a string that's as unique as possible for this asset
	// but at the same time the same on all threads
	const id = useMemo(
		() =>
			`media-audio-${random(
				src,
			)}-${sequenceContext?.cumulatedFrom}-${sequenceContext?.relativeFrom}-${sequenceContext?.durationInFrames}`,
		[
			src,
			sequenceContext?.cumulatedFrom,
			sequenceContext?.relativeFrom,
			sequenceContext?.durationInFrames,
		],
	);

	const maxCacheSize = useMaxMediaCacheSize(logLevel);
	const mediaCache = useRenderMediaCache(logLevel);
	const delayRenderScope = useContext(Internals.DelayRenderContextType);

	const firstRenderedFrame = useRef<number | null>(null);
	const audioEnabled = Internals.useAudioEnabled();
	const mediaPlaybackRate = (playbackRate ?? 1) * sequencePlaybackRate;
	const effectivePitch =
		(toneFrequency ?? 1) / (preservePitch ? mediaPlaybackRate : 1);
	// The clock origin may precede the visible start because of a trim or parent.
	const visibleStart =
		startInVideo -
		(sequenceContext?.cumulatedNegativeFrom ?? 0) / sequencePlaybackRate;
	const entranceGap = absoluteFrame - visibleStart;
	const precedingDuration =
		environment.isClientSideRendering &&
		effectivePitch === 1 &&
		entranceGap > 0.000001 &&
		entranceGap < 1
			? entranceGap / fps
			: 0;
	const precedingSampleOffset =
		Math.round((visibleStart * sampleRate) / fps) -
		Math.round(((absoluteFrame - 1) * sampleRate) / fps);
	const {isMutedForPlayback, shouldUseAudio} = Internals.useMediaAudioState({
		muted: muted ?? false,
		volume: null,
		audioEnabled,
	});

	useLayoutEffect(() => {
		// Recover the mount's opening. A later loop iteration or retime can
		// also move the visible clock, but isn't a new mount.
		firstRenderedFrame.current ??= absoluteFrame;
		const timestamp = frame / sequencePlaybackRate / fps;
		const durationInSeconds = 1 / fps;

		if (!shouldUseAudio) {
			return;
		}

		if (replaceWithHtml5Audio) {
			return;
		}

		let cancelled = false;
		const newHandle = delayRender(`Extracting audio for frame ${frame}`, {
			retries: delayRenderRetries ?? undefined,
			timeoutInMilliseconds: delayRenderTimeoutInMilliseconds ?? undefined,
		});

		const stopTracking =
			environment.isClientSideRendering && delayRenderScope
				? mediaCache.trackRenderHandle(delayRenderScope, newHandle)
				: () => {};

		const request = {
			sampleRate,
			src,
			timeInSeconds: timestamp,
			durationInSeconds,
			playbackRate: mediaPlaybackRate,
			logLevel,
			includeAudio: shouldUseAudio,
			includeVideo: false,
			isClientSideRendering: environment.isClientSideRendering,
			loop: loop ?? false,
			audioStreamIndex: audioStreamIndex ?? null,
			trimAfter,
			trimBefore,
			fps,
			maxCacheSize,
			credentials,
			requestInit: initialRequestInit,
			mediaCache,
		};
		extractFrameViaBroadcastChannel(request)
			.then(async (result) => {
				if (cancelled || mediaCache.isDisposed()) {
					return;
				}

				const handleError = (
					error: Error,
					clientSideError: Error,
					fallbackMessage: string,
				) => {
					const [action, errorToUse] = callOnErrorAndResolve({
						onError,
						error,
						disallowFallback: disallowFallbackToHtml5Audio ?? false,
						isClientSideRendering: environment.isClientSideRendering,
						clientSideError,
					});
					if (action === 'fail') {
						cancelRender(errorToUse);
					}

					Internals.Log.warn(
						{logLevel, tag: '@remotion/media'},
						fallbackMessage,
					);

					setReplaceWithHtml5Audio(true);
				};

				if (
					(result.type === 'unknown-container-format' ||
						result.type === 'network-error') &&
					result.error
				) {
					handleError(
						result.error,
						result.error,
						`Failed to read ${src}: ${result.error.message}${result.type === 'network-error' ? ' (the resource may not be CORS-enabled, see https://remotion.dev/docs/cors-issues)' : ''}, falling back to <Html5Audio>`,
					);
					return;
				}

				if (result.type === 'unknown-container-format') {
					handleError(
						new Error(`Unknown container format ${src}.`),
						new Error(
							`Cannot render audio "${src}": Unknown container format. See supported formats: https://www.remotion.dev/docs/mediabunny/formats`,
						),
						`Unknown container format for ${src} (Supported formats: https://www.remotion.dev/docs/mediabunny/formats), falling back to <Html5Audio>`,
					);
					return;
				}

				if (result.type === 'cannot-decode') {
					handleError(
						result.error,
						new Error(`Cannot render audio "${src}": ${result.error.message}`, {
							cause: result.error,
						}),
						`Cannot decode ${src}, falling back to <Html5Audio>`,
					);
					return;
				}

				if (result.type === 'cannot-decode-alpha') {
					throw new Error(
						`Cannot decode alpha component for ${src}, and 'disallowFallbackToHtml5Audio' was set. But this should never happen, since you used the <Audio> tag. Please report this as a bug.`,
					);
				}

				if (result.type === 'cannot-decode-prores') {
					throw new Error(
						`Encountered ProRes media for ${src}. But this should never happen, since you used the <Audio> tag. Please report this as a bug.`,
					);
				}

				if (result.type === 'network-error') {
					handleError(
						new Error(`Network error fetching ${src}.`),
						new Error(
							`Cannot render audio "${src}": Network error while fetching the audio (possibly CORS).`,
						),
						`Network error fetching ${src} (the resource may not be CORS-enabled, see https://remotion.dev/docs/cors-issues), falling back to <Html5Audio>`,
					);
					return;
				}

				const {audio, durationInSeconds: assetDurationInSeconds} = result;

				const volumePropsFrame = frameForVolumeProp({
					behavior: loopVolumeCurveBehavior ?? 'repeat',
					loop: loop ?? false,
					assetDurationInSeconds: assetDurationInSeconds ?? 0,
					fps,
					frame,
					startsAt,
					playbackRate: playbackRate ?? 1,
					trimBefore,
					trimAfter,
				});
				const volume = Internals.evaluateVolume({
					volume: volumeProp,
					frame: volumePropsFrame,
					mediaVolume: 1,
				});

				Internals.warnAboutTooHighVolume(volume);

				if (audio && volume > 0) {
					const prefix =
						precedingDuration > 0 &&
						firstRenderedFrame.current === absoluteFrame
							? await extractFrameViaBroadcastChannel({
									...request,
									timeInSeconds: Math.max(0, timestamp - precedingDuration),
									durationInSeconds: precedingDuration,
								})
							: null;
					if (cancelled || mediaCache.isDisposed()) {
						return;
					}

					const precedingAudio =
						prefix?.type === 'success' ? prefix.audio?.data : undefined;
					if (precedingAudio) {
						applyVolume(precedingAudio, volume);
					}

					applyVolume(audio.data, volume);
					registerRenderAsset({
						type: 'inline-audio',
						id,
						audio: environment.isClientSideRendering
							? audio.data
							: Array.from(audio.data),
						frame: absoluteFrame,
						startInVideo,
						timestamp: audio.timestamp,
						duration: audio.durationInMicroSeconds,
						toneFrequency: effectivePitch,
						precedingAudio: precedingAudio
							? {startSample: precedingSampleOffset, data: precedingAudio}
							: undefined,
					});
				}

				stopTracking();
				continueRender(newHandle);
			})
			.catch((error) => {
				if (cancelled || mediaCache.isDisposed()) {
					return;
				}

				cancelRender(error);
			});

		return () => {
			cancelled = true;
			stopTracking();
			continueRender(newHandle);
			unregisterRenderAsset(id);
		};
	}, [
		sampleRate,
		absoluteFrame,
		continueRender,
		cancelRender,
		delayRender,
		delayRenderRetries,
		delayRenderTimeoutInMilliseconds,
		disallowFallbackToHtml5Audio,
		environment.isClientSideRendering,
		fps,
		frame,
		id,
		logLevel,
		loop,
		loopVolumeCurveBehavior,
		shouldUseAudio,
		playbackRate,
		sequencePlaybackRate,
		effectivePitch,
		mediaPlaybackRate,
		precedingDuration,
		precedingSampleOffset,
		registerRenderAsset,
		src,
		startInVideo,
		startsAt,
		unregisterRenderAsset,
		volumeProp,
		audioStreamIndex,
		trimAfter,
		trimBefore,
		replaceWithHtml5Audio,
		maxCacheSize,
		onError,
		credentials,
		initialRequestInit,
		mediaCache,
		delayRenderScope,
	]);

	if (replaceWithHtml5Audio) {
		return (
			<Html5Audio
				src={src}
				playbackRate={playbackRate}
				muted={isMutedForPlayback}
				loop={loop}
				volume={volumeProp}
				delayRenderRetries={delayRenderRetries}
				delayRenderTimeoutInMilliseconds={delayRenderTimeoutInMilliseconds}
				style={style}
				loopVolumeCurveBehavior={loopVolumeCurveBehavior}
				audioStreamIndex={audioStreamIndex}
				useWebAudioApi={fallbackHtml5AudioProps?.useWebAudioApi}
				onError={fallbackHtml5AudioProps?.onError}
				toneFrequency={toneFrequency}
				acceptableTimeShiftInSeconds={
					fallbackHtml5AudioProps?.acceptableTimeShiftInSeconds
				}
				preservePitch={
					fallbackHtml5AudioProps?.preservePitch ?? preservePitch ?? true
				}
				name={name}
				showInTimeline={showInTimeline}
			/>
		);
	}

	return null;
};
