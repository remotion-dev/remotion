import type React from 'react';
import {useContext, useLayoutEffect, useState} from 'react';
import {
	Html5Audio,
	Internals,
	useDelayRender,
	useRemotionEnvironment,
} from 'remotion';
import {useMaxMediaCacheSize, useRenderMediaCache} from '../caches';
import {applyVolume} from '../convert-audiodata/apply-volume';
import {extractMediaWindow} from '../extract-media-window';
import {useMediaTiming} from '../media-timing';
import {callOnErrorAndResolve} from '../on-error';
import {useRenderAssetId} from '../use-render-asset-id';
import {useValidateConstantMediaProps} from '../use-validate-constant-media-props';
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
	const absoluteFrame = Internals.useTimelinePosition();
	useValidateConstantMediaProps({
		component: 'Audio',
		src,
		props: {
			playbackRate: playbackRate ?? 1,
			toneFrequency: toneFrequency ?? 1,
			preservePitch: preservePitch ?? null,
			loopVolumeCurveBehavior: loopVolumeCurveBehavior ?? 'repeat',
		},
	});

	const videoConfig = Internals.useUnsafeVideoConfig();
	const {registerRenderAsset, unregisterRenderAsset} = useContext(
		Internals.RenderAssetManager,
	);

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

	const {timing, outputFrame, frame} = useMediaTiming({
		component: 'Audio',
		playbackRate: playbackRate ?? 1,
		toneFrequency: toneFrequency ?? 1,
		preservePitch: preservePitch ?? false,
		loop: loop ?? false,
		behavior: loopVolumeCurveBehavior ?? 'repeat',
		trimBefore,
		trimAfter,
	});
	const startInVideo = timing.origin;
	const {getId} = useRenderAssetId('audio', src, toneFrequency ?? 1, trimAfter);

	const maxCacheSize = useMaxMediaCacheSize(logLevel);
	const mediaCache = useRenderMediaCache(logLevel, src);
	const delayRenderScope = useContext(Internals.DelayRenderContextType);

	const audioEnabled = Internals.useAudioEnabled();

	const {isMutedForPlayback, shouldUseAudio} = Internals.useMediaAudioState({
		muted: muted ?? false,
		volume: null,
		audioEnabled,
	});

	useLayoutEffect(() => {
		const id = getId();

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

		extractMediaWindow({
			sampleRate,
			src,
			timing,
			outputFrame,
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
		})
			.then(({result, window: mediaWindow}) => {
				if (cancelled || mediaCache.isDisposed()) {
					return;
				}

				const handleError = (
					error: Error,
					clientSideError: Error,
					fallbackMessage: string,
				) => {
					const [action, errorToUse] = callOnErrorAndResolve({
						hasDynamicTiming: timing.dynamic,
						onError,
						error,
						disallowFallback: disallowFallbackToHtml5Audio ?? false,
						isClientSideRendering: environment.isClientSideRendering,
						clientSideError,
					});
					if (action === 'fail') {
						cancelRender(errorToUse);
						return;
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

				const volumePropsFrame = timing.dynamic
					? mediaWindow.callbackFrame
					: timing.positionAt(outputFrame, assetDurationInSeconds)
							.callbackFrame;
				const volume = Internals.evaluateVolume({
					volume: volumeProp,
					frame: volumePropsFrame,
					mediaVolume: 1,
				});

				Internals.warnAboutTooHighVolume(volume);

				if (audio && volume > 0) {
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
						dynamicPitch: timing.dynamicPitch,
						toneFrequency: mediaWindow.toneFrequency,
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
		timing,
		outputFrame,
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
		getId,
		logLevel,
		loop,
		shouldUseAudio,
		registerRenderAsset,
		src,
		startInVideo,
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

	if (
		replaceWithHtml5Audio &&
		typeof playbackRate !== 'function' &&
		typeof toneFrequency !== 'function'
	) {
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
