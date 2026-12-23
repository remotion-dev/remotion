import React, {
	useCallback,
	useContext,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import type {PlaybackRate} from 'remotion';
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
	useDelayRender,
	useRemotionEnvironment,
	useVideoConfig,
} from 'remotion';
import {useMaxMediaCacheSize, useRenderMediaCache} from '../caches';
import {extractMediaWindow} from '../extract-media-window';
import {useMediaTiming} from '../media-timing';
import {type MediaOnError, callOnErrorAndResolve} from '../on-error';
import {ProResDecoderNotEnabledError} from '../prores-error';
import type {MediaRequestInit} from '../request-init';
import {useRenderAssetId} from '../use-render-asset-id';
import {useValidateConstantMediaProps} from '../use-validate-constant-media-props';
import type {ToneFrequency} from '../validate-tone-frequency';
import type {
	FallbackOffthreadVideoProps,
	MaxCanvasSinkFrameSize,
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
	readonly playbackRate: PlaybackRate;
	readonly style: React.CSSProperties;
	readonly delayRenderRetries: number | null;
	readonly delayRenderTimeoutInMilliseconds: number | null;
	readonly fallbackOffthreadVideoProps: FallbackOffthreadVideoProps;
	readonly audioStreamIndex: number | null;
	readonly disallowFallbackToOffthreadVideo: boolean;
	readonly _remotionInternalStack: string | undefined;
	readonly toneFrequency: ToneFrequency;
	readonly preservePitch: boolean | null;
	readonly trimBeforeValue: number | undefined;
	readonly trimAfterValue: number | undefined;
	readonly headless: boolean;
	readonly onError: MediaOnError | undefined;
	readonly credentials: RequestCredentials | undefined;
	readonly requestInit: MediaRequestInit | undefined;
	readonly objectFit: VideoObjectFit;
	readonly maxCanvasSinkFrameSize: MaxCanvasSinkFrameSize | null;
	readonly effects: EffectDefinitionAndStack<unknown>[];
	readonly effectsOutputSize: EffectsOutputSize | null;
};

type FallbackToOffthreadVideo = {
	durationInSeconds: number | null;
};

// A fitted proxy crops to the CSS box. Keep the original bitmap when
// native object-fit can paint outside that box or a clone would lose animations.
const needsOriginalCanvas = (canvas: HTMLCanvasElement) => {
	// The native fitting pass queries the document tree. It cannot replace
	// a canvas inside a shadow root to restore the decoded aspect ratio.
	if (canvas.getRootNode() !== canvas.ownerDocument) return true;

	const style = getComputedStyle(canvas);
	return (
		// The proxy's translation changes the containing block for fixed backgrounds.
		(style.backgroundImage !== 'none' &&
			style.backgroundAttachment
				.split(',')
				.some((value) => value.trim() === 'fixed')) ||
		((style.objectFit === 'cover' || style.objectPosition !== '50% 50%') &&
			(style.overflowX === 'visible' || style.overflowY === 'visible')) ||
		canvas.getAnimations().length > 0
	);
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
	maxCanvasSinkFrameSize,
	effects,
	effectsOutputSize,
	...props
}) => {
	if (!src) {
		throw new TypeError('No `src` was passed to <Video>.');
	}

	const audioContext = useContext(Internals.SharedAudioContext);
	const sampleRate = audioContext?.sampleRate ?? 48000;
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

	const {timing, absoluteFrame, outputFrame} = useMediaTiming({
		component: 'Video',
		playbackRate: playbackRate ?? 1,
		toneFrequency: toneFrequency ?? 1,
		preservePitch: preservePitch ?? false,
		loop: loop ?? false,
		behavior: loopVolumeCurveBehavior ?? 'repeat',
		trimBefore: trimBeforeValue,
		trimAfter: trimAfterValue,
	});
	const {getId, baseId} = useRenderAssetId(
		'video',
		src,
		toneFrequency,
		trimAfterValue,
	);

	const environment = useRemotionEnvironment();
	// Authored HtmlInCanvas and canvas transitions capture descendants before the
	// web renderer can correct object-fit using their decoded dimensions.
	const ancestorPaintState = useContext(Internals.HtmlInCanvasAncestorContext);
	const inCanvasTransition = useContext(Internals.CanvasTransitionContext);
	const canResize =
		!inCanvasTransition &&
		ancestorPaintState === null &&
		environment.isClientSideRendering &&
		objectFitProp !== 'none' &&
		objectFitProp !== 'scale-down' &&
		!onCanvasUpdated &&
		!onVideoFrame &&
		effects.length === 0;
	const maxWidth = canResize
		? (maxCanvasSinkFrameSize?.width ?? Infinity)
		: Infinity;
	const maxHeight = canResize
		? (maxCanvasSinkFrameSize?.height ?? Infinity)
		: Infinity;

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
		const id = getId();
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

		const timestamp = outputFrame / fps;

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
				? mediaCache.trackRenderHandle(delayRenderScope, newHandle)
				: () => {};

		extractMediaWindow({
			id,
			absoluteFrame,
			volume: volumeProp,
			sampleRate,
			src,
			timing,
			logLevel,
			includeAudio: shouldUseAudio,
			includeVideo: videoEnabled,
			allowVideoFrame:
				!onVideoFrame && !onCanvasUpdated && effects.length === 0,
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
			.then(async ({result, asset}) => {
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
						hasDynamicTiming: timing.dynamic,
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

				const {frame: renderFrame} = result;

				if (renderFrame) {
					try {
						onVideoFrame?.(renderFrame);
						const context = canvasRef.current?.getContext('2d', {
							alpha: true,
						});
						// Could be in headless mode
						if (context) {
							const width =
								'displayWidth' in renderFrame
									? renderFrame.displayWidth
									: renderFrame.width;
							const height =
								'displayHeight' in renderFrame
									? renderFrame.displayHeight
									: renderFrame.height;
							const limit = Math.min(1, maxWidth / width, maxHeight / height);
							// Native capture fits a capped frame with a temporary canvas.
							// Replacing an animated canvas loses its animation, including
							// paused effects, and forces the whole scene into DOM capture.
							const scale =
								limit < 1 && needsOriginalCanvas(context.canvas) ? 1 : limit;
							context.canvas.width = Math.max(1, Math.round(width * scale));
							context.canvas.height = Math.max(1, Math.round(height * scale));
							context.canvas.style.aspectRatio = `${width} / ${height}`;
							if (
								context.canvas.width !== width ||
								context.canvas.height !== height
							) {
								Internals.videoCanvasFrameSizes.set(context.canvas, {
									width,
									height,
								});
								context.drawImage(
									renderFrame,
									0,
									0,
									context.canvas.width,
									context.canvas.height,
								);
							} else {
								Internals.videoCanvasFrameSizes.delete(context.canvas);
								context.drawImage(renderFrame, 0, 0);
							}

							if (effects.length > 0) {
								const completed = await Internals.runEffectChain({
									state: effectChainState.get(width, height)!,
									source: context.canvas,
									effects,
									output: context.canvas,
									width,
									height,
								});

								if (!completed || cancelled || mediaCache.isDisposed()) {
									return;
								}
							}
						}
					} finally {
						renderFrame.close();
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

				if (asset) registerRenderAsset(asset);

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
		timing,
		outputFrame,
		absoluteFrame,
		continueRender,
		delayRender,
		delayRenderRetries,
		delayRenderTimeoutInMilliseconds,
		environment.isClientSideRendering,
		fps,
		getId,
		logLevel,
		loop,
		shouldUseAudio,
		onVideoFrame,
		onCanvasUpdated,
		maxWidth,
		maxHeight,
		registerRenderAsset,
		src,
		unregisterRenderAsset,
		volumeProp,
		replaceWithOffthreadVideo,
		audioStreamIndex,
		disallowFallbackToOffthreadVideo,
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

	if (
		replaceWithOffthreadVideo &&
		typeof playbackRate === 'number' &&
		typeof toneFrequency === 'number'
	) {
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
				id={baseId}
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
