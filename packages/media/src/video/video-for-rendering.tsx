import React, {
	useCallback,
	useContext,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import type {EffectsOutputSize} from 'remotion';
import type {
	EffectDefinitionAndStack,
	LogLevel,
	LoopVolumeCurveBehavior,
	OnVideoFrame,
	VolumeProp,
} from 'remotion';
import {
	Internals,
	Loop,
	useCurrentFrame,
	useDelayRender,
	useRemotionEnvironment,
	useVideoConfig,
} from 'remotion';
import {useMaxMediaCacheSize, useRenderMediaCache} from '../caches';
import {applyVolume} from '../convert-audiodata/apply-volume';
import {getAudioRenderDuration} from '../get-audio-render-duration';
import {frameForVolumeProp} from '../looped-frame';
import {type MediaOnError, callOnErrorAndResolve} from '../on-error';
import {ProResDecoderNotEnabledError} from '../prores-error';
import type {MediaRequestInit} from '../request-init';
import {useRenderAssetId} from '../use-render-asset-id';
import {useValidateConstantMediaProps} from '../use-validate-constant-media-props';
import {extractFrameViaBroadcastChannel} from '../video-extraction/extract-frame-via-broadcast-channel';
import type {
	FallbackOffthreadVideoProps,
	NativeVideoProps,
	VideoObjectFit,
} from './props';
import {warnAboutObjectFitInStyleOrClassName} from './warn-object-fit-css';

type InnerVideoProps = NativeVideoProps & {
	readonly className: string | undefined;
	readonly loop: boolean;
	readonly src: string;
	readonly logLevel: LogLevel;
	readonly muted: boolean;
	readonly volume: VolumeProp;
	readonly loopVolumeCurveBehavior: LoopVolumeCurveBehavior;
	readonly onVideoFrame: OnVideoFrame | undefined;
	readonly onCanvasUpdated: ((canvas: HTMLCanvasElement) => void) | null;
	readonly playbackRate: number;
	readonly style: React.CSSProperties;
	readonly delayRenderRetries: number | null;
	readonly delayRenderTimeoutInMilliseconds: number | null;
	readonly fallbackOffthreadVideoProps: FallbackOffthreadVideoProps;
	readonly audioStreamIndex: number | null;
	readonly disallowFallbackToOffthreadVideo: boolean;
	readonly _remotionInternalStack: string | undefined;
	readonly toneFrequency: number;
	readonly preservePitch: boolean | null;
	readonly trimBeforeValue: number | undefined;
	readonly trimAfterValue: number | undefined;
	readonly headless: boolean;
	readonly onError: MediaOnError | undefined;
	readonly credentials: RequestCredentials | undefined;
	readonly requestInit: MediaRequestInit | undefined;
	readonly objectFit: VideoObjectFit;
	readonly effects: EffectDefinitionAndStack<unknown>[];
	readonly effectsOutputSize: EffectsOutputSize | null;
};

type FallbackToOffthreadVideo = {
	durationInSeconds: number | null;
};

const isOutOfFlow = (node: HTMLElement) => {
	const {position} = getComputedStyle(node);
	return position === 'absolute' || position === 'fixed';
};

// Percentage sizes can depend on the canvas itself inside a shrink-to-fit
// parent. Only follow explicit sizes. Out-of-flow children cannot size a parent.
const hasDefiniteSize = (
	canvas: HTMLCanvasElement,
	axis: 'width' | 'height',
) => {
	for (let node: HTMLElement | null = canvas; node; node = node.parentElement) {
		const value = node.style[axis];
		if (!(parseFloat(value) > 0)) {
			return false;
		}

		if (!value.endsWith('%')) {
			return true;
		}

		if (isOutOfFlow(node)) {
			return true;
		}
	}

	return false;
};

// A rotated or skewed bounding box does not measure the local canvas axes.
const hasNonAxisAlignedTransform = (canvas: HTMLCanvasElement) => {
	for (let node: HTMLElement | null = canvas; node; node = node.parentElement) {
		const {rotate, transform, perspective} = getComputedStyle(node);
		if (rotate !== 'none' || perspective !== 'none') {
			return true;
		}

		if (transform !== 'none') {
			const matrix = new DOMMatrixReadOnly(transform);
			if (!matrix.is2D || matrix.b !== 0 || matrix.c !== 0) {
				return true;
			}
		}
	}

	return false;
};

const getVideoCanvasSize = ({
	canvas,
	scale,
	width,
	height,
}: {
	canvas: HTMLCanvasElement;
	scale: number;
	width: number;
	height: number;
}) => {
	const rect = canvas.getBoundingClientRect();
	const css = getComputedStyle(canvas);
	const fit = css.objectFit;
	if (
		fit === 'none' ||
		fit === 'scale-down' ||
		rect.width === 0 ||
		rect.height === 0 ||
		css.imageRendering !== 'auto' ||
		!hasDefiniteSize(canvas, 'width') ||
		!hasDefiniteSize(canvas, 'height') ||
		hasNonAxisAlignedTransform(canvas)
	) {
		return {width, height};
	}

	if (fit === 'fill') {
		return {
			width: Math.min(width, Math.ceil(rect.width * scale)),
			height: Math.min(height, Math.ceil(rect.height * scale)),
		};
	}

	const boxWidth = parseFloat(css.width);
	const boxHeight = parseFloat(css.height);
	if (!(boxWidth > 0 && boxHeight > 0)) {
		return {width, height};
	}

	const transform = Math.max(rect.width / boxWidth, rect.height / boxHeight);
	const fitScale =
		fit === 'cover'
			? Math.max(boxWidth / width, boxHeight / height)
			: Math.min(boxWidth / width, boxHeight / height);
	const ratio = Math.min(1, scale * transform * fitScale);
	return {
		width: Math.ceil(width * ratio),
		height: Math.ceil(height * ratio),
	};
};

export const VideoForRendering: React.FC<InnerVideoProps> = ({
	volume: volumeProp,
	playbackRate,
	src,
	muted,
	loopVolumeCurveBehavior,
	delayRenderRetries,
	delayRenderTimeoutInMilliseconds,
	onVideoFrame,
	onCanvasUpdated,
	logLevel,
	loop,
	style,
	className,
	fallbackOffthreadVideoProps,
	audioStreamIndex,
	disallowFallbackToOffthreadVideo,
	_remotionInternalStack,
	toneFrequency,
	preservePitch,
	trimAfterValue,
	trimBeforeValue,
	headless,
	onError,
	credentials,
	requestInit,
	objectFit: objectFitProp,
	effects,
	effectsOutputSize,
	...props
}) => {
	if (!src) {
		throw new TypeError('No `src` was passed to <Video>.');
	}

	const audioContext = useContext(Internals.SharedAudioContext);
	const sampleRate = audioContext?.sampleRate ?? 48000;
	const frame = useCurrentFrame();
	const absoluteFrame = Internals.useTimelinePosition();
	useValidateConstantMediaProps({
		component: 'Video',
		src,
		props: {
			playbackRate,
			toneFrequency,
			preservePitch,
			loopVolumeCurveBehavior,
		},
	});

	const {fps} = useVideoConfig();
	const {registerRenderAsset, unregisterRenderAsset} = useContext(
		Internals.RenderAssetManager,
	);
	const startsAt = Internals.useMediaStartsAt();
	const sequenceContext = useContext(Internals.SequenceContext);
	const sequencePlaybackRate = sequenceContext?.playbackRate ?? 1;
	const startInVideo = sequenceContext
		? sequenceContext.cumulatedFrom + sequenceContext.relativeFrom
		: 0;

	const id = useRenderAssetId('video', src, toneFrequency);

	const environment = useRemotionEnvironment();
	const {isInsideFreeze} = Internals.useTimelineContext();
	const density = useContext(Internals.PixelDensityContext);
	const renderScale =
		environment.isClientSideRendering &&
		// Frozen frames may be reused as their ancestors grow between captures.
		!isInsideFreeze &&
		!onVideoFrame &&
		!onCanvasUpdated &&
		effects.length === 0
			? density
			: null;
	const durationInSeconds = getAudioRenderDuration({
		fps,
		frame,
		sequence: sequenceContext,
	});
	const {delayRender, continueRender, cancelRender} = useDelayRender();

	const canvasRef = useRef<HTMLCanvasElement>(null);
	const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
	const handleFallbackVideoFrame = useCallback(
		(image: CanvasImageSource) => {
			onVideoFrame?.(image);
			if (onCanvasUpdated === null || !(image instanceof HTMLImageElement)) {
				return;
			}

			const canvas =
				fallbackCanvasRef.current ?? document.createElement('canvas');
			fallbackCanvasRef.current = canvas;
			if (canvas.width !== image.naturalWidth)
				canvas.width = image.naturalWidth;
			if (canvas.height !== image.naturalHeight)
				canvas.height = image.naturalHeight;
			const context = canvas.getContext('2d');
			if (context) {
				context.clearRect(0, 0, canvas.width, canvas.height);
				context.drawImage(image, 0, 0);
				onCanvasUpdated(canvas);
			}
		},
		[onCanvasUpdated, onVideoFrame],
	);
	const [replaceWithOffthreadVideo, setReplaceWithOffthreadVideo] = useState<
		FallbackToOffthreadVideo | false
	>(false);
	const [initialRequestInit] = useState(requestInit);

	const audioEnabled = Internals.useAudioEnabled();
	const videoEnabled = Internals.useVideoEnabled();
	const {isMutedForPlayback, shouldUseAudio} = Internals.useMediaAudioState({
		muted,
		volume: null,
		audioEnabled,
	});

	const maxCacheSize = useMaxMediaCacheSize(logLevel);
	const mediaCache = useRenderMediaCache(logLevel, src);
	const delayRenderScope = useContext(Internals.DelayRenderContextType);
	const effectChainState = Internals.useEffectChainState(effectsOutputSize);

	const [error, setError] = useState<Error | null>(null);

	if (error) {
		throw error;
	}

	useLayoutEffect(() => {
		if (!videoEnabled && !shouldUseAudio) {
			return;
		}

		if (!canvasRef.current && !headless) {
			return;
		}

		if (replaceWithOffthreadVideo) {
			return;
		}

		if (!canvasRef.current?.getContext && !headless) {
			return setError(
				new Error(
					'Canvas does not have .getContext() method available. This could be because <Video> was mounted inside an <svg> tag.',
				),
			);
		}

		const timestamp = frame / sequencePlaybackRate / fps;

		let cancelled = false;
		const newHandle = delayRender(
			`Extracting frame at time ${timestamp} from ${src}`,
			{
				retries: delayRenderRetries ?? undefined,
				timeoutInMilliseconds: delayRenderTimeoutInMilliseconds ?? undefined,
			},
		);

		const stopTracking =
			environment.isClientSideRendering && delayRenderScope
				? mediaCache.trackRenderHandle(
						delayRenderScope,
						newHandle,
						// In-flow siblings may resize a flex or grid track after decoding.
						canvasRef.current !== null && !isOutOfFlow(canvasRef.current),
					)
				: () => {};

		extractFrameViaBroadcastChannel({
			sampleRate,
			src,
			timeInSeconds: timestamp,
			durationInSeconds,
			playbackRate: playbackRate * sequencePlaybackRate,
			logLevel,
			includeAudio: shouldUseAudio,
			includeVideo: videoEnabled,
			isClientSideRendering: environment.isClientSideRendering,
			loop,
			audioStreamIndex,
			trimAfter: trimAfterValue,
			trimBefore: trimBeforeValue,
			fps,
			maxCacheSize,
			credentials,
			requestInit: initialRequestInit,
			mediaCache,
		})
			.then(async (result) => {
				if (cancelled || mediaCache.isDisposed()) {
					if (result.type === 'success') {
						result.frame?.close();
					}

					return;
				}

				const handleError = (
					err: Error,
					clientSideError: Error,
					fallbackMessage: string,
					mediaDurationInSeconds: number | null,
				) => {
					const [action, errorToUse] = callOnErrorAndResolve({
						onError,
						error: err,
						disallowFallback: disallowFallbackToOffthreadVideo,
						isClientSideRendering: environment.isClientSideRendering,
						clientSideError,
					});

					if (action === 'fail') {
						cancelRender(errorToUse);
						return;
					}

					// action === 'fallback'
					if (window.remotion_isMainTab) {
						Internals.Log.warn(
							{logLevel, tag: '@remotion/media'},
							fallbackMessage,
						);
					}

					setReplaceWithOffthreadVideo({
						durationInSeconds: mediaDurationInSeconds,
					});
				};

				if (
					(result.type === 'unknown-container-format' ||
						result.type === 'network-error') &&
					result.error
				) {
					handleError(
						result.error,
						result.error,
						`Failed to read ${src}: ${result.error.message}${result.type === 'network-error' ? ' (the resource may not be CORS-enabled, see https://remotion.dev/docs/cors-issues)' : ''}, falling back to <OffthreadVideo>`,
						null,
					);
					return;
				}

				if (result.type === 'unknown-container-format') {
					handleError(
						new Error(`Unknown container format ${src}.`),
						new Error(
							`Cannot render video "${src}": Unknown container format. See supported formats: https://www.remotion.dev/docs/mediabunny/formats`,
						),
						`Unknown container format for ${src} (Supported formats: https://www.remotion.dev/docs/mediabunny/formats), falling back to <OffthreadVideo>`,
						null,
					);
					return;
				}

				if (result.type === 'cannot-decode') {
					handleError(
						result.error,
						new Error(`Cannot render video "${src}": ${result.error.message}`, {
							cause: result.error,
						}),
						`Cannot decode ${src}, falling back to <OffthreadVideo>`,
						result.durationInSeconds,
					);
					return;
				}

				if (result.type === 'cannot-decode-prores') {
					// Unrecoverable: ProRes must not silently fall back to
					// <OffthreadVideo>. Registering the decoder is the only fix.
					// Notify onError once for observability, then hard-fail.
					const proresError = new ProResDecoderNotEnabledError(src);
					onError?.(proresError);
					cancelRender(proresError);
					return;
				}

				if (result.type === 'cannot-decode-alpha') {
					handleError(
						new Error(`Cannot decode alpha component for ${src}.`),
						new Error(
							`Cannot render video "${src}": The alpha channel could not be decoded by the browser.`,
						),
						`Cannot decode alpha component for ${src}, falling back to <OffthreadVideo>`,
						result.durationInSeconds,
					);
					return;
				}

				if (result.type === 'network-error') {
					handleError(
						new Error(`Network error fetching ${src}.`),
						new Error(
							`Cannot render video "${src}": Network error while fetching the video (possibly CORS).`,
						),
						`Network error fetching ${src} (the resource may not be CORS-enabled, see https://remotion.dev/docs/cors-issues), falling back to <OffthreadVideo>`,
						null,
					);
					return;
				}

				const {
					frame: imageBitmap,
					audio,
					durationInSeconds: assetDurationInSeconds,
				} = result;

				if (imageBitmap) {
					try {
						onVideoFrame?.(imageBitmap);
						const context = canvasRef.current?.getContext('2d', {
							alpha: true,
						});
						// Could be in headless mode
						if (context) {
							const size =
								// A pending delayRender() can still change the layer's layout.
								renderScale === null ||
								!delayRenderScope ||
								mediaCache.hasPendingLayout(delayRenderScope, newHandle)
									? imageBitmap
									: getVideoCanvasSize({
											canvas: context.canvas,
											scale: renderScale,
											width: imageBitmap.width,
											height: imageBitmap.height,
										});
							context.canvas.width = size.width;
							context.canvas.height = size.height;
							context.canvas.style.aspectRatio = `${imageBitmap.width} / ${imageBitmap.height}`;

							context.drawImage(imageBitmap, 0, 0, size.width, size.height);

							if (effects.length > 0) {
								const completed = await Internals.runEffectChain({
									state: effectChainState.get(
										imageBitmap.width,
										imageBitmap.height,
									)!,
									source: context.canvas,
									effects,
									output: context.canvas,
									width: imageBitmap.width,
									height: imageBitmap.height,
								});

								if (!completed || cancelled || mediaCache.isDisposed()) {
									return;
								}
							}
						}
					} finally {
						imageBitmap.close();
					}
				} else if (videoEnabled) {
					// A video that only starts at time 0.033sec
					// we shall not crash here but clear the canvas
					const context = canvasRef.current?.getContext('2d', {
						alpha: true,
					});
					if (context) {
						context.clearRect(
							0,
							0,
							context.canvas.width,
							context.canvas.height,
						);
					}
				}

				if (canvasRef.current) onCanvasUpdated?.(canvasRef.current);

				const volumePropsFrame = frameForVolumeProp({
					behavior: loopVolumeCurveBehavior,
					loop,
					assetDurationInSeconds: assetDurationInSeconds ?? 0,
					fps,
					frame,
					startsAt,
					playbackRate,
					trimBefore: trimBeforeValue,
					trimAfter: trimAfterValue,
				});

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
						toneFrequency:
							toneFrequency /
							(preservePitch ? playbackRate * sequencePlaybackRate : 1),
					});
				}

				stopTracking();
				continueRender(newHandle);
			})
			.catch((err) => {
				if (cancelled || mediaCache.isDisposed()) {
					return;
				}

				cancelRender(err);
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
		delayRender,
		delayRenderRetries,
		delayRenderTimeoutInMilliseconds,
		environment.isClientSideRendering,
		fps,
		frame,
		id,
		logLevel,
		loop,
		loopVolumeCurveBehavior,
		shouldUseAudio,
		onVideoFrame,
		onCanvasUpdated,
		playbackRate,
		sequencePlaybackRate,
		durationInSeconds,
		renderScale,
		registerRenderAsset,
		src,
		startInVideo,
		startsAt,
		unregisterRenderAsset,
		volumeProp,
		replaceWithOffthreadVideo,
		audioStreamIndex,
		disallowFallbackToOffthreadVideo,
		toneFrequency,
		preservePitch,
		trimAfterValue,
		trimBeforeValue,
		videoEnabled,
		maxCacheSize,
		cancelRender,
		headless,
		onError,
		credentials,
		effectChainState,
		effects,
		initialRequestInit,
		mediaCache,
		delayRenderScope,
	]);

	warnAboutObjectFitInStyleOrClassName({style, className, logLevel});

	const classNameValue = useMemo(() => {
		return [Internals.OBJECTFIT_CONTAIN_CLASS_NAME, className]
			.filter(Internals.truthy)
			.join(' ');
	}, [className]);

	const styleWithObjectFit: React.CSSProperties = useMemo(() => {
		return {
			...style,
			objectFit: objectFitProp,
		};
	}, [objectFitProp, style]);

	if (replaceWithOffthreadVideo) {
		const fallback = (
			<Internals.InnerOffthreadVideo
				{...props}
				src={src}
				playbackRate={playbackRate ?? 1}
				muted={isMutedForPlayback}
				acceptableTimeShiftInSeconds={
					fallbackOffthreadVideoProps?.acceptableTimeShiftInSeconds
				}
				loopVolumeCurveBehavior={loopVolumeCurveBehavior ?? 'repeat'}
				delayRenderRetries={delayRenderRetries ?? undefined}
				delayRenderTimeoutInMilliseconds={
					delayRenderTimeoutInMilliseconds ?? undefined
				}
				name={'Fallback to <OffthreadVideo>'}
				style={styleWithObjectFit}
				allowAmplificationDuringRender
				transparent={fallbackOffthreadVideoProps?.transparent ?? true}
				toneMapped={fallbackOffthreadVideoProps?.toneMapped ?? true}
				audioStreamIndex={audioStreamIndex ?? 0}
				className={className}
				onVideoFrame={
					onVideoFrame || onCanvasUpdated ? handleFallbackVideoFrame : undefined
				}
				volume={volumeProp}
				id={id}
				onError={fallbackOffthreadVideoProps?.onError}
				toneFrequency={toneFrequency}
				// these shouldn't matter during rendering / should not appear at all
				showInTimeline={false}
				crossOrigin={fallbackOffthreadVideoProps?.crossOrigin}
				onAutoPlayError={fallbackOffthreadVideoProps?.onAutoPlayError ?? null}
				pauseWhenBuffering={
					fallbackOffthreadVideoProps?.pauseWhenBuffering ?? false
				}
				trimAfter={trimAfterValue}
				durationInFrames={undefined}
				trimBefore={trimBeforeValue}
				useWebAudioApi={fallbackOffthreadVideoProps?.useWebAudioApi ?? false}
				preservePitch={
					fallbackOffthreadVideoProps?.preservePitch ?? preservePitch ?? true
				}
				startFrom={undefined}
				endAt={undefined}
				_remotionInternalStack={_remotionInternalStack}
				_remotionInternalNativeLoopPassed={false}
			/>
		);

		if (loop) {
			if (!replaceWithOffthreadVideo.durationInSeconds) {
				const err = new Error(
					`Cannot render video ${src}: @remotion/media was unable to render, and fell back to <OffthreadVideo>. Also, "loop" was set, but <OffthreadVideo> does not support looping and @remotion/media could also not determine the duration of the video.`,
				);

				cancelRender(err);

				throw err;
			}

			return (
				<Loop
					layout="none"
					durationInFrames={Internals.calculateMediaDuration({
						trimAfter: trimAfterValue,
						mediaDurationInFrames:
							replaceWithOffthreadVideo.durationInSeconds * fps,
						playbackRate,
						trimBefore: trimBeforeValue,
					})}
				>
					{fallback}
				</Loop>
			);
		}

		return fallback;
	}

	if (headless) {
		return null;
	}

	return (
		<canvas
			{...props}
			ref={canvasRef}
			style={styleWithObjectFit}
			className={classNameValue}
		/>
	);
};
