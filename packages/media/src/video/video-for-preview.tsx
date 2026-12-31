import React, {
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useReducer,
	useRef,
	useState,
} from 'react';
import type {PlaybackRate} from 'remotion';
import type {EffectsOutputSize} from 'remotion';
import type {
	EffectDefinitionAndStack,
	LogLevel,
	LoopVolumeCurveBehavior,
	OnVideoFrame as NativeOnVideoFrame,
	SequenceControls,
	StaticFile,
	VolumeProp,
} from 'remotion';
import {
	Html5Video,
	Internals,
	useBufferState,
	useRemotionEnvironment,
} from 'remotion';
import {getSharedInputCacheKey} from '../get-shared-input';
import {MediaPlayer} from '../media-player';
import {useMediaTiming} from '../media-timing';
import {type MediaOnError, callOnErrorAndResolve} from '../on-error';
import {
	initialPreviewPlayerStatus,
	previewPlayerStatusReducer,
} from '../preview-player-status';
import {ProResDecoderNotEnabledError} from '../prores-error';
import type {MediaRequestInit} from '../request-init';
import {useCommonEffects} from '../use-common-effects';
import {useMediaPlayerMuted} from '../use-media-player-muted';
import {useValidateConstantMediaProps} from '../use-validate-constant-media-props';
import type {ToneFrequency} from '../validate-tone-frequency';
import type {
	FallbackOffthreadVideoProps,
	MaxCanvasSinkFrameSize,
	NativeVideoProps,
	OnVideoFrame,
	VideoObjectFit,
} from './props';
import {cacheVideoFrame, getCachedVideoFrame} from './video-frame-cache';
import {warnAboutObjectFitInStyleOrClassName} from './warn-object-fit-css';

const {
	useUnsafeVideoConfig,
	SharedAudioContext,
	useMediaVolumeState,
	evaluateVolume,
	warnAboutTooHighVolume,
	usePreload,
	SequenceContext,
	useEffectChainState,
	usePlaying,
	useBuffering,
	useMediaAudioState,
} = Internals;

type VideoForPreviewProps = NativeVideoProps & {
	readonly src: string;
	readonly style: React.CSSProperties | undefined;
	readonly playbackRate: PlaybackRate;
	readonly preservePitch: boolean | null;
	readonly toneFrequency: ToneFrequency;
	readonly logLevel: LogLevel;
	readonly className: string | undefined;
	readonly muted: boolean;
	readonly volume: VolumeProp;
	readonly loopVolumeCurveBehavior: LoopVolumeCurveBehavior;
	readonly onVideoFrame: OnVideoFrame | undefined;
	readonly onCanvasUpdated: ((canvas: HTMLCanvasElement) => void) | null;
	readonly showInTimeline: boolean;
	readonly loop: boolean;
	readonly trimAfter: number | undefined;
	readonly trimBefore: number | undefined;
	readonly _remotionInternalStack: string | null;
	readonly disallowFallbackToOffthreadVideo: boolean;
	readonly fallbackOffthreadVideoProps: FallbackOffthreadVideoProps;
	readonly audioStreamIndex: number | null;
	readonly debugOverlay: boolean;
	readonly headless: boolean;
	readonly onError: MediaOnError | undefined;
	readonly credentials: RequestCredentials | undefined;
	readonly requestInit: MediaRequestInit | undefined;
	readonly objectFit: VideoObjectFit;
	readonly maxCanvasSinkFrameSize: MaxCanvasSinkFrameSize | null;
	// null when the prop is omitted: the decoder holds, the native fallback keeps its own default.
	readonly pauseWhenBuffering: boolean | null;
	readonly setMediaDurationInSeconds: (durationInSeconds: number) => void;
	readonly _experimentalInitiallyDrawCachedFrame: boolean;
	readonly effects: EffectDefinitionAndStack<unknown>[];
	readonly effectsOutputSize: EffectsOutputSize | null;
};

type VideoForPreviewAssertedShowingProps = VideoForPreviewProps & {
	readonly clock: ReturnType<typeof useMediaTiming>;
};

const studioVideoCanvases = new Map<
	HTMLCanvasElement,
	{sourceKey: string; getPlainFrameTime: () => number | null}
>();

const VideoForPreviewAssertedShowing: React.FC<
	VideoForPreviewAssertedShowingProps
> = ({
	src: unpreloadedSrc,
	clock,
	style,
	playbackRate,
	toneFrequency,
	preservePitch,
	logLevel,
	className,
	muted,
	volume,
	loopVolumeCurveBehavior,
	onVideoFrame,
	onCanvasUpdated,
	showInTimeline,
	loop,
	trimAfter,
	trimBefore,
	_remotionInternalStack,
	disallowFallbackToOffthreadVideo,
	fallbackOffthreadVideoProps,
	audioStreamIndex,
	debugOverlay,
	headless,
	onError,
	credentials,
	requestInit,
	objectFit: objectFitProp,
	maxCanvasSinkFrameSize,
	pauseWhenBuffering,
	_experimentalInitiallyDrawCachedFrame,
	effects,
	effectsOutputSize,
	setMediaDurationInSeconds,
	...props
}) => {
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const setCanvasRef = useCallback((canvas: HTMLCanvasElement | null) => {
		const previousCanvas = canvasRef.current;
		canvasRef.current = canvas;
		if (!previousCanvas || previousCanvas === canvas) {
			return;
		}

		queueMicrotask(() => {
			if (!previousCanvas.isConnected && canvasRef.current !== previousCanvas) {
				previousCanvas.width = 0;
				previousCanvas.height = 0;
			}
		});
	}, []);
	const {isStudio} = useRemotionEnvironment();
	const [staticFiles, setStaticFiles] = useState<StaticFile[] | null>(() =>
		isStudio ? (window.remotion_staticFiles ?? null) : null,
	);
	useEffect(() => {
		if (!isStudio) {
			return;
		}

		const update = () => setStaticFiles(window.remotion_staticFiles ?? null);
		update();
		window.addEventListener(Internals.WATCH_REMOTION_STATIC_FILES, update);
		return () => {
			window.removeEventListener(Internals.WATCH_REMOTION_STATIC_FILES, update);
		};
	}, [isStudio]);

	const knownStaticFile = useMemo(
		() =>
			isStudio
				? (window.remotion_staticFiles?.find(
						(file) => file.src === unpreloadedSrc,
					) ?? null)
				: null,
		[isStudio, unpreloadedSrc],
	);
	const {missing: missingStaticFile, src: resolvedSrc} = useMemo(() => {
		const unchanged = {missing: null, src: unpreloadedSrc};
		if (!isStudio || !staticFiles) {
			return unchanged;
		}

		let fileName = knownStaticFile?.name ?? null;
		if (fileName === null) {
			const staticBase = window.remotion_staticBase;
			if (
				typeof staticBase !== 'string' ||
				(staticBase === '' &&
					(!unpreloadedSrc.startsWith('/') || unpreloadedSrc.startsWith('//')))
			) {
				return unchanged;
			}

			try {
				const source = new URL(unpreloadedSrc, window.location.href);
				const base = new URL(`${staticBase}/`, window.location.href);
				if (
					source.origin !== base.origin ||
					!source.pathname.startsWith(base.pathname)
				) {
					return unchanged;
				}

				fileName = decodeURIComponent(
					source.pathname.slice(base.pathname.length),
				);
			} catch {
				return unchanged;
			}
		}

		const file = staticFiles.find((entry) => entry.name === fileName);
		return {
			missing: file ? null : fileName,
			src: file?.src.startsWith('blob:') ? file.src : unpreloadedSrc,
		};
	}, [isStudio, knownStaticFile, staticFiles, unpreloadedSrc]);
	const src = usePreload(resolvedSrc);
	const videoConfig = useUnsafeVideoConfig();
	const mediaPlayerRef = useRef<MediaPlayer | null>(null);
	const initialTrimBeforeRef = useRef(trimBefore);
	const initialTrimAfterRef = useRef(trimAfter);
	const initialOnVideoFrameRef = useRef(onVideoFrame);
	const localFrameRef = useRef(clock.frame);
	localFrameRef.current = clock.frame;
	const onCanvasUpdatedRef = useRef(onCanvasUpdated);
	onCanvasUpdatedRef.current = onCanvasUpdated;
	const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
	const fallbackVideoRef = useRef<HTMLVideoElement | null>(null);
	const handleFallbackVideoFrame = useCallback<NativeOnVideoFrame>(
		(image, _now, metadata) => {
			if (!(image instanceof HTMLVideoElement)) {
				return;
			}

			onVideoFrame?.(image, {
				localFrame: localFrameRef.current,
				mediaTime: metadata?.mediaTime ?? image.currentTime,
			});
			if (onCanvasUpdated === null || image.readyState < 2) {
				return;
			}

			const canvas =
				fallbackCanvasRef.current ?? document.createElement('canvas');
			fallbackCanvasRef.current = canvas;
			if (canvas.width !== image.videoWidth) canvas.width = image.videoWidth;
			if (canvas.height !== image.videoHeight)
				canvas.height = image.videoHeight;
			const context = canvas.getContext('2d');
			if (context) {
				context.clearRect(0, 0, canvas.width, canvas.height);
				context.drawImage(image, 0, 0);
				onCanvasUpdated(canvas);
			}
		},
		[onCanvasUpdated, onVideoFrame],
	);
	const [initialRequestInit] = useState(requestInit);

	const [status, dispatchStatus] = useReducer(
		previewPlayerStatusReducer,
		initialPreviewPlayerStatus,
	);
	const [knownDuration, setKnownDuration] = useState<number | null>(null);
	const mediaPlayerReady = status.type === 'ready';
	const shouldFallbackToNativeVideo = status.type === 'fallback';
	const terminalError = status.type === 'failed' ? status.error : null;
	Internals.useEmitVideoFrame({
		ref: fallbackVideoRef,
		onVideoFrame:
			shouldFallbackToNativeVideo &&
			!disallowFallbackToOffthreadVideo &&
			onCanvasUpdated !== null &&
			!onVideoFrame
				? handleFallbackVideoFrame
				: null,
	});

	const playing = usePlaying();
	const {playbackRate: globalPlaybackRate} = Internals.usePlaybackRate();
	const preservePitchOnPlayback = useContext(Internals.PlaybackPitchContext);
	const sharedAudioContext = useContext(SharedAudioContext);
	const buffer = useBufferState();

	const [mediaVolume] = useMediaVolumeState();

	const {timing, outputFrame, frame, absoluteFrame} = clock;
	const ramp = timing.requiresAudioWindows ? timing : null;
	const rampRef = useRef(ramp);
	rampRef.current = ramp;
	const position = timing.positionAt(outputFrame, knownDuration);
	const volumePropFrame = position.callbackFrame;
	if (typeof toneFrequency === 'function') {
		timing.pitchAt(volumePropFrame);
	}

	const userPreferredVolume = evaluateVolume({
		frame: volumePropFrame,
		volume,
		mediaVolume,
	});

	if (!videoConfig) {
		throw new Error('No video config found');
	}

	warnAboutTooHighVolume(userPreferredVolume);

	const effectChainState = useEffectChainState(effectsOutputSize);

	const effectsRef = useRef(effects);

	const onErrorRef = useRef(onError);
	onErrorRef.current = onError;
	const disallowFallbackRef = useRef(disallowFallbackToOffthreadVideo);
	disallowFallbackRef.current = disallowFallbackToOffthreadVideo;

	const effectChainStateRef = useRef(effectChainState);
	effectChainStateRef.current = effectChainState;

	const maxCanvasSinkFrameSizeRef = useRef(maxCanvasSinkFrameSize);
	maxCanvasSinkFrameSizeRef.current = maxCanvasSinkFrameSize;

	const pauseWhenBufferingRef = useRef(pauseWhenBuffering ?? true);
	pauseWhenBufferingRef.current = pauseWhenBuffering ?? true;

	const parentSequence = useContext(SequenceContext);
	const isPremounting = Boolean(parentSequence?.premounting);
	const isPostmounting = Boolean(parentSequence?.postmounting);
	const sequenceOffset = (parentSequence?.absoluteFrom ?? 0) / videoConfig.fps;

	const effectivePlaybackRate =
		ramp || typeof playbackRate === 'function'
			? 1
			: playbackRate * (parentSequence?.playbackRate ?? 1);
	const effectiveToneFrequency =
		(ramp || typeof toneFrequency === 'function'
			? 1
			: (toneFrequency ?? 1) / (preservePitch ? effectivePlaybackRate : 1)) /
		(preservePitchOnPlayback && globalPlaybackRate > 0
			? globalPlaybackRate
			: 1);

	const sequenceDurationInFrames = timing.durationInFrames;
	const currentTime = outputFrame / videoConfig.fps;

	const {seek, frameRef} = useContext(Internals.SetTimelineContext);
	const timelineFrame = frameRef.current[videoConfig.id];
	const timelineRevisionRef = useRef<number | null>(null);
	timelineRevisionRef.current = seek?.revision.current ?? null;
	const currentTimeRef = useRef(currentTime);
	currentTimeRef.current = currentTime;

	const preloadedSrc = usePreload(src);
	const audioEnabled = Internals.useAudioEnabled();
	// TODO: Consider Sequence hidden
	const {isMutedForPlayback: effectiveMuted} = useMediaAudioState({
		muted: muted || audioEnabled === false,
		volume: userPreferredVolume,
		audioEnabled: audioEnabled !== false,
	});
	const mediaPlayerMuted = useMediaPlayerMuted(muted);

	const isPlayerBuffering = useBuffering();
	const initialPlaying = useRef(playing && !isPlayerBuffering);
	// A player that does not hold the clock starts by catching up even while the
	// clock is buffering: drawing its mount-time frame would show a stale picture
	// once the clock moves on without it.
	const initialCatchesUp = useRef(playing && pauseWhenBuffering === false);
	const initialIsPremounting = useRef(isPremounting);
	const initialIsPostmounting = useRef(isPostmounting);
	const initialGlobalPlaybackRate = useRef(globalPlaybackRate);
	const initialPlaybackRate = useRef(effectivePlaybackRate);
	const initialToneFrequency = useRef(effectiveToneFrequency);
	const initialMuted = useRef(mediaPlayerMuted);
	const initialVolume = useRef(userPreferredVolume);
	const initialSequenceDuration = useRef(sequenceDurationInFrames);
	const initialSequenceOffset = useRef(sequenceOffset);
	const hasDrawnRealFrameRef = useRef(false);
	const isPremountingRef = useRef(isPremounting);
	isPremountingRef.current = isPremounting;

	const maxWidth = maxCanvasSinkFrameSize?.width;
	const maxHeight = maxCanvasSinkFrameSize?.height;
	const studioSourceKey = useMemo(
		() =>
			isStudio
				? JSON.stringify([
						getSharedInputCacheKey({
							src: preloadedSrc,
							credentials,
							requestInit: initialRequestInit,
						}),
						maxWidth,
						maxHeight,
					])
				: null,
		[
			credentials,
			initialRequestInit,
			isStudio,
			maxHeight,
			maxWidth,
			preloadedSrc,
		],
	);
	const studioSourceKeyRef = useRef(studioSourceKey);
	studioSourceKeyRef.current = studioSourceKey;
	const appliedFrameSizeRef = useRef(maxCanvasSinkFrameSize);
	const copiedFrameRef = useRef<{
		canvas: HTMLCanvasElement;
		sourceKey: string;
		mediaTime: number;
		width: number;
		height: number;
	} | null>(null);
	const canSharePausedFrame =
		!shouldFallbackToNativeVideo &&
		terminalError === null &&
		!playing &&
		!loop &&
		!debugOverlay &&
		!onVideoFrame &&
		effects.length === 0 &&
		!_experimentalInitiallyDrawCachedFrame;
	const canSharePausedFrameRef = useRef(canSharePausedFrame);
	canSharePausedFrameRef.current = canSharePausedFrame;
	const mediaTime = ((trimBefore ?? 0) + position.sourceFrame) / timing.fps;
	const mediaTimeRef = useRef(mediaTime);
	mediaTimeRef.current = mediaTime;
	const canReceivePausedFrame =
		canSharePausedFrame && !isPremounting && !isPostmounting && !headless;
	useLayoutEffect(() => {
		const canvas = canvasRef.current;
		if (
			!canvas ||
			!studioSourceKey ||
			!canReceivePausedFrame ||
			mediaPlayerRef.current
		) {
			return;
		}

		for (const [source, previous] of studioVideoCanvases) {
			if (
				source !== canvas &&
				previous.sourceKey === studioSourceKey &&
				previous.getPlainFrameTime() === mediaTimeRef.current
			) {
				const context = canvas.getContext('2d');
				if (!context) {
					return;
				}

				canvas.width = source.width;
				canvas.height = source.height;
				context.drawImage(source, 0, 0);
				copiedFrameRef.current = {
					canvas,
					sourceKey: studioSourceKey,
					mediaTime: mediaTimeRef.current,
					width: canvas.width,
					height: canvas.height,
				};
				break;
			}
		}
	}, [canReceivePausedFrame, studioSourceKey]);

	useLayoutEffect(() => {
		if (!_experimentalInitiallyDrawCachedFrame) {
			return;
		}

		const canvas = canvasRef.current;
		if (!canvas) {
			return;
		}

		const cached = getCachedVideoFrame(src);
		if (!cached) {
			return;
		}

		canvas.width = cached.width;
		canvas.height = cached.height;
		const ctx = canvas.getContext('2d', {
			alpha: true,
		});
		if (!ctx) {
			return;
		}

		ctx.drawImage(cached, 0, 0);
	}, [_experimentalInitiallyDrawCachedFrame, src]);

	useLayoutEffect(() => {
		if (!_experimentalInitiallyDrawCachedFrame) {
			return;
		}

		const currentCanvasRef = canvasRef;
		return () => {
			const canvas = currentCanvasRef.current;

			if (
				!canvas ||
				!hasDrawnRealFrameRef.current ||
				isPremountingRef.current
			) {
				return;
			}

			cacheVideoFrame(src, canvas);
		};
	}, [_experimentalInitiallyDrawCachedFrame, src]);

	useEffect(() => {
		if (missingStaticFile !== null) {
			return;
		}

		// The context is created after commit. Avoid initializing a silent player
		// that would immediately be replaced when its audio context becomes ready.
		if (sharedAudioContext?.audioContextPending) {
			return;
		}

		const sharedAudioContextForMediaPlayer =
			sharedAudioContext?.audioContext && sharedAudioContext.gainNode
				? {
						audioContext: sharedAudioContext.audioContext,
						gainNode: sharedAudioContext.gainNode,
						audioSyncAnchor: sharedAudioContext.audioSyncAnchor,
						scheduleAudioNode: sharedAudioContext.scheduleAudioNode,
						unscheduleAudioNode: sharedAudioContext.unscheduleAudioNode,
					}
				: null;

		const canvas = canvasRef.current;
		try {
			const player = new MediaPlayer({
				ramp: rampRef.current,
				canvas,
				src: preloadedSrc,
				logLevel,
				sharedAudioContext: sharedAudioContextForMediaPlayer,
				loop,
				trimAfter: initialTrimAfterRef.current,
				trimBefore: initialTrimBeforeRef.current,
				fps: videoConfig.fps,
				playbackRate: initialPlaybackRate.current,
				toneFrequency: initialToneFrequency.current,
				audioStreamIndex,
				debugOverlay,
				bufferState: buffer,
				isPremounting: initialIsPremounting.current,
				isPostmounting: initialIsPostmounting.current,
				globalPlaybackRate: initialGlobalPlaybackRate.current,
				durationInFrames: initialSequenceDuration.current,
				onVideoFrameCallback: initialOnVideoFrameRef.current ?? null,
				getLocalFrame: () => localFrameRef.current,
				playing: initialPlaying.current,
				sequenceOffset: initialSequenceOffset.current,
				credentials,
				requestInit: initialRequestInit,
				tagType: 'video',
				getEffects: () => effectsRef.current,
				getEffectChainState: (width, height) =>
					effectChainStateRef.current?.get(width, height)!,
				maxCanvasSinkFrameSize: maxCanvasSinkFrameSizeRef.current,
				pauseWhenBuffering: pauseWhenBufferingRef.current,
				catchUpOnStart: initialCatchesUp.current,
				onError: (error) => {
					const [action, errorToUse] = callOnErrorAndResolve({
						hasDynamicTiming: rampRef.current?.dynamic ?? false,
						onError: onErrorRef.current,
						error,
						disallowFallback: disallowFallbackRef.current,
						isRendering: false,
						isClientSideRendering: false,
						clientSideError: error,
					});
					if (action === 'handled') {
						mediaPlayerRef.current?.dispose();
						return;
					}

					dispatchStatus(
						action === 'fallback'
							? {type: 'fallback-requested'}
							: {type: 'failed', error: errorToUse},
					);
				},
			});
			player.setCanvasUpdateCallback(onCanvasUpdatedRef.current);

			appliedFrameSizeRef.current = maxCanvasSinkFrameSizeRef.current;
			if (canvas && isStudio) {
				const inputKey = getSharedInputCacheKey({
					src: preloadedSrc,
					credentials,
					requestInit: initialRequestInit,
				});
				const copied = copiedFrameRef.current;
				copiedFrameRef.current = null;
				studioVideoCanvases.set(canvas, {
					get sourceKey() {
						return JSON.stringify([
							inputKey,
							appliedFrameSizeRef.current?.width,
							appliedFrameSizeRef.current?.height,
						]);
					},
					getPlainFrameTime: () => {
						if (!canSharePausedFrameRef.current) {
							return null;
						}

						const copiedTime =
							copied?.canvas === canvas &&
							copied.sourceKey === studioSourceKeyRef.current &&
							copied.mediaTime === mediaTimeRef.current &&
							copied.width === canvas.width &&
							copied.height === canvas.height
								? copied.mediaTime
								: null;
						return player.videoIteratorManager
							? player.videoIteratorManager.getPlainFrameTime(copiedTime)
							: copiedTime;
					},
				});
			}

			mediaPlayerRef.current = player;
			player
				.initialize(
					currentTimeRef.current,
					initialMuted.current,
					initialVolume.current,
					timelineRevisionRef.current,
				)
				.then((result) => {
					if (result.type === 'disposed') {
						return;
					}

					const handleError = (error: Error, fallbackMessage: string) => {
						const [action, errorToUse] = callOnErrorAndResolve({
							hasDynamicTiming: rampRef.current?.dynamic ?? false,
							onError: onErrorRef.current,
							error,
							disallowFallback: disallowFallbackToOffthreadVideo,
							isRendering: false,
							isClientSideRendering: false,
							clientSideError: error,
						});
						if (action === 'handled') {
							player.dispose();
							return;
						}

						if (action === 'fail') {
							dispatchStatus({type: 'failed', error: errorToUse});
							return;
						}

						// action === 'fallback'
						Internals.Log.warn(
							{logLevel, tag: '@remotion/media'},
							fallbackMessage,
						);
						dispatchStatus({type: 'fallback-requested'});
					};

					if (
						result.type === 'unknown-container-format' ||
						result.type === 'network-error'
					) {
						// The catch below applies onError and the existing fallback policy.
						throw result.error;
					}

					if (result.type === 'cannot-decode') {
						handleError(
							result.error,
							`Cannot decode ${preloadedSrc}, falling back to <OffthreadVideo>`,
						);
						return;
					}

					if (result.type === 'cannot-decode-prores') {
						// A native <video> can't decode ProRes either, so we must not fall back.
						throw new ProResDecoderNotEnabledError(preloadedSrc);
					}

					if (result.type === 'no-tracks') {
						handleError(
							new Error(`No video or audio tracks found for ${preloadedSrc}.`),
							`No video or audio tracks found for ${preloadedSrc}, falling back to <OffthreadVideo>`,
						);
						return;
					}

					if (result.type === 'success') {
						dispatchStatus({type: 'init-succeeded'});
						setMediaDurationInSeconds(result.durationInSeconds);
						setKnownDuration(result.durationInSeconds);

						hasDrawnRealFrameRef.current = true;
					}
				})
				.catch((error) => {
					// ProRes without a registered decoder is unrecoverable and must not
					// fall back to a native <video> (which cannot decode it either).
					if (error instanceof ProResDecoderNotEnabledError) {
						onErrorRef.current?.(error);
						dispatchStatus({type: 'failed', error});
						return;
					}

					const [action, errorToUse] = callOnErrorAndResolve({
						hasDynamicTiming: rampRef.current?.dynamic ?? false,
						onError: onErrorRef.current,
						error,
						disallowFallback: disallowFallbackToOffthreadVideo,
						isRendering: false,
						isClientSideRendering: false,
						clientSideError: error,
					});
					if (action === 'handled') {
						player.dispose();
						return;
					}

					if (action === 'fail') {
						dispatchStatus({type: 'failed', error: errorToUse});
						return;
					}

					Internals.Log.error(
						{logLevel, tag: '@remotion/media'},
						'[VideoForPreview] Failed to initialize MediaPlayer',
						errorToUse,
					);
					dispatchStatus({type: 'fallback-requested'});
				});
		} catch (error) {
			const [action, errorToUse] = callOnErrorAndResolve({
				hasDynamicTiming: rampRef.current?.dynamic ?? false,
				error: error as Error,
				onError: onErrorRef.current,
				disallowFallback: disallowFallbackToOffthreadVideo,
				isRendering: false,
				isClientSideRendering: false,
				clientSideError: error as Error,
			});
			if (action === 'handled') {
				mediaPlayerRef.current?.dispose();
			} else if (action === 'fail') {
				dispatchStatus({type: 'failed', error: errorToUse});
			} else {
				Internals.Log.error(
					{logLevel, tag: '@remotion/media'},
					'[VideoForPreview] MediaPlayer initialization failed',
					errorToUse,
				);
				dispatchStatus({type: 'fallback-requested'});
			}
		}

		return () => {
			if (canvas) {
				studioVideoCanvases.delete(canvas);
			}

			if (mediaPlayerRef.current) {
				Internals.Log.trace(
					{logLevel, tag: '@remotion/media'},
					`[VideoForPreview] Disposing MediaPlayer`,
				);
				mediaPlayerRef.current.dispose();
				mediaPlayerRef.current = null;
			}

			dispatchStatus({type: 'reset'});
			hasDrawnRealFrameRef.current = false;
		};
	}, [
		audioStreamIndex,
		buffer,
		debugOverlay,
		disallowFallbackToOffthreadVideo,
		logLevel,
		loop,
		missingStaticFile,
		preloadedSrc,
		sharedAudioContext,
		videoConfig.fps,
		credentials,
		initialRequestInit,
		setMediaDurationInSeconds,
		isStudio,
	]);

	warnAboutObjectFitInStyleOrClassName({style, className, logLevel});

	const classNameValue = useMemo(() => {
		return [Internals.OBJECTFIT_CONTAIN_CLASS_NAME, className]
			.filter(Internals.truthy)
			.join(' ');
	}, [className]);

	useCommonEffects({
		ramp,
		mediaPlayerRef,
		mediaPlayerReady,
		currentTimeRef,
		playing,
		isPlayerBuffering,
		frame,
		trimBefore,
		trimAfter,
		effectiveMuted: mediaPlayerMuted,
		userPreferredVolume,
		playbackRate: effectivePlaybackRate,
		toneFrequency: effectiveToneFrequency,
		globalPlaybackRate,
		fps: videoConfig.fps,
		sequenceOffset,
		loop,
		durationInFrames: sequenceDurationInFrames,
		isPremounting,
		isPostmounting,
		currentTime,
		logLevel,
		label: 'VideoForPreview',
	});

	useLayoutEffect(() => {
		const mediaPlayer = mediaPlayerRef.current;
		if (!mediaPlayer || !mediaPlayerReady) {
			return;
		}

		mediaPlayer.setDebugOverlay(debugOverlay);
	}, [debugOverlay, mediaPlayerReady]);

	useLayoutEffect(() => {
		const mediaPlayer = mediaPlayerRef.current;
		if (!mediaPlayer || !mediaPlayerReady) {
			return;
		}

		appliedFrameSizeRef.current = maxCanvasSinkFrameSizeRef.current;
		mediaPlayer.setMaxCanvasSinkFrameSize(
			maxCanvasSinkFrameSizeRef.current,
			playing,
		);
	}, [maxWidth, maxHeight, mediaPlayerReady, playing]);

	// Applied as soon as the player exists: a change during a slow
	// initialization must be able to release its buffering handle.
	useLayoutEffect(() => {
		mediaPlayerRef.current?.setPauseWhenBuffering(pauseWhenBuffering ?? true);
	}, [pauseWhenBuffering]);

	useLayoutEffect(() => {
		const mediaPlayer = mediaPlayerRef.current;
		if (!mediaPlayer || !mediaPlayerReady) {
			return;
		}

		mediaPlayer.setVideoFrameCallback(onVideoFrame ?? null);
		mediaPlayer.setCanvasUpdateCallback(onCanvasUpdated);
	}, [onVideoFrame, onCanvasUpdated, mediaPlayerReady]);

	const lastEffectsTime = useRef(currentTime);
	const lastTimelineFrame = useRef(timelineFrame);
	const lastChangeWasEffectEdit = useRef(false);
	useLayoutEffect(() => {
		const timeChanged = lastEffectsTime.current !== currentTime;
		const playheadMoved =
			timeChanged || lastTimelineFrame.current !== timelineFrame;
		lastTimelineFrame.current = timelineFrame;
		lastEffectsTime.current = currentTime;
		const mediaPlayer = mediaPlayerRef.current;
		if (effectsRef.current !== effects) {
			// A seek can pick up a paused edit before its queued redraw starts.
			// Classify it by the commit that requested it, not the queue entry.
			effectsRef.current = effects;
			mediaPlayer?.videoIteratorManager?.cancelStaleEffect(
				!playheadMoved || lastChangeWasEffectEdit.current,
			);
			lastChangeWasEffectEdit.current = !playheadMoved;
		} else if (playheadMoved) {
			lastChangeWasEffectEdit.current = false;
		}

		if (!mediaPlayer || !mediaPlayerReady || timeChanged) {
			return;
		}

		mediaPlayer
			.redrawVideoEffects({
				localFrame: localFrameRef.current,
				mediaTime: mediaTimeRef.current,
			})
			.catch(() => {
				// Player may have been disposed between layout and the async redraw.
			});
	}, [
		currentTime,
		timelineFrame,
		effects,
		effectsOutputSize?.width,
		effectsOutputSize?.height,
		mediaPlayerReady,
		mediaPlayerRef,
	]);

	// Estimate one output frame ahead. The seek still selects the exact sample.
	let prefetchTime: number | null = null;
	if (
		mediaPlayerReady &&
		playing &&
		!isPlayerBuffering &&
		!isPostmounting &&
		globalPlaybackRate > 0
	) {
		const parentRate =
			parentSequence?.frameMapping?.ranges(absoluteFrame, absoluteFrame + 1)[0]
				?.rate ??
			parentSequence?.playbackRate ??
			1;
		const rate = Internals.getPlaybackRateAtFrame(
			playbackRate,
			Math.max(0, Math.floor(position.callbackFrame)),
		);
		prefetchTime = mediaTime + (parentRate * rate) / timing.fps;
	}

	useLayoutEffect(() => {
		if (prefetchTime !== null) {
			mediaPlayerRef.current?.prefetchVideoFrame(prefetchTime);
		}
	}, [prefetchTime]);

	const actualStyle: React.CSSProperties = useMemo(() => {
		return {
			...style,
			// TODO: Previousy we did hide on isSequenceHidden
			objectFit: objectFitProp,
		};
	}, [objectFitProp, style]);

	if (missingStaticFile !== null) {
		if (headless) {
			return null;
		}

		return (
			<div
				{...props}
				className={className}
				role="img"
				aria-label={`Media unavailable: ${missingStaticFile}`}
				style={{
					width: 300,
					height: 150,
					...actualStyle,
					backgroundColor: '#2a1819',
				}}
			>
				<svg width="100%" height="100%" viewBox="0 0 480 270">
					<g
						fill="none"
						stroke="#d58d90"
						strokeWidth={2}
						strokeLinejoin="round"
					>
						<path
							d="M238.680 70.333C237.925 70.054 237.138 69.781 236.267 69.496C233.039 68.442 229.044 67.527 225.665 67.071C225.134 66.999 224.413 66.958 224.036 66.977C222.881 67.040 221.950 67.223 221.011 67.580C220.543 67.757 219.776 68.140 219.354 68.405C217.588 69.513 216.242 71.177 215.540 73.114C215.400 73.498 215.021 74.721 214.777 75.563C213.154 81.191 212.233 87.345 212.035 93.858C212.003 94.896 212.003 97.366 212.035 98.386C212.167 102.705 212.580 106.603 213.328 110.579C213.632 112.188 214.119 114.349 214.401 115.331C214.978 117.326 216.155 119.024 217.829 120.269C218.951 121.104 220.225 121.664 221.636 121.938C222.316 122.071 223.214 122.131 223.875 122.088C224.789 122.028 226.603 121.784 228.077 121.521C231.772 120.863 235.310 119.914 238.680 118.680L235.460 104.720L240.980 93.910L234.540 86.550Z"
							transform="translate(-6 0) rotate(-8 230 97)"
						/>
						<path
							d="M238.680 118.680C241.370 117.695 243.953 116.529 246.423 115.182C249.948 113.259 252.961 111.177 255.868 108.651C258.765 106.137 261.235 103.433 263.409 100.398C263.913 99.696 264.166 99.286 264.420 98.770C265.071 97.438 265.377 96.114 265.375 94.633C265.375 93.253 265.114 92.027 264.552 90.773C264.282 90.167 264.024 89.733 263.445 88.908C261.312 85.871 258.946 83.225 256.061 80.653C251.588 76.668 246.276 73.399 240.344 70.979C239.793 70.755 239.246 70.542 238.680 70.333L234.540 86.550L240.980 93.910L235.460 104.720Z"
							transform="translate(7 2) rotate(9 254 97)"
						/>
					</g>
					<text
						x={240}
						y={155}
						textAnchor="middle"
						fill="#ffe1e1"
						fontFamily="Arial, sans-serif"
						fontSize={24}
					>
						Media unavailable
					</text>
					<foreignObject x={20} y={158} width={440} height={50}>
						<div
							style={{
								color: '#d58d90',
								fontFamily: 'Arial, sans-serif',
								fontSize: 14,
								textAlign: 'center',
								overflowWrap: 'anywhere',
							}}
						>
							{missingStaticFile}
						</div>
					</foreignObject>
				</svg>
			</div>
		);
	}

	if (terminalError) {
		throw terminalError;
	}

	if (
		shouldFallbackToNativeVideo &&
		!disallowFallbackToOffthreadVideo &&
		typeof playbackRate === 'number' &&
		typeof toneFrequency === 'number'
	) {
		// <Video> will fallback to <VideoForPreview> anyway
		// not using <OffthreadVideo> because it does not support looping
		return (
			<Html5Video
				{...props}
				ref={fallbackVideoRef}
				src={src}
				style={actualStyle}
				className={className}
				muted={effectiveMuted}
				volume={volume}
				onVideoFrame={onVideoFrame ? handleFallbackVideoFrame : undefined}
				trimAfter={trimAfter}
				trimBefore={trimBefore}
				playbackRate={playbackRate}
				toneFrequency={toneFrequency}
				loopVolumeCurveBehavior={loopVolumeCurveBehavior}
				name={'<Html5Video> (fallback)'}
				loop={loop}
				showInTimeline={showInTimeline}
				_remotionInternalStack={_remotionInternalStack ?? undefined}
				{...(pauseWhenBuffering === null ? {} : {pauseWhenBuffering})}
				{...fallbackOffthreadVideoProps}
				preservePitch={
					fallbackOffthreadVideoProps?.preservePitch ?? preservePitch ?? true
				}
			/>
		);
	}

	if (headless) {
		return null;
	}

	return (
		<canvas
			{...props}
			ref={setCanvasRef}
			// Don't set width and height here.
			// Width is set in the video iterator manager, if props are being updated, they are being applied again by React.
			// This will lead to inefficient resizes.
			style={actualStyle}
			className={classNameValue}
		/>
	);
};

export const VideoForPreview: React.FC<
	VideoForPreviewProps & {
		readonly controls: SequenceControls | undefined;
	}
> = (props) => {
	useValidateConstantMediaProps({
		component: 'Video',
		src: props.src,
		props: {
			playbackRate: props.playbackRate,
			toneFrequency: props.toneFrequency,
			preservePitch: props.preservePitch,
			loopVolumeCurveBehavior: props.loopVolumeCurveBehavior,
		},
	});

	const {
		playbackRate,
		toneFrequency,
		preservePitch,
		loop,
		loopVolumeCurveBehavior,
		trimBefore,
		trimAfter,
	} = props;
	const clock = useMediaTiming({
		component: 'Video',
		playbackRate,
		toneFrequency: toneFrequency ?? 1,
		preservePitch: preservePitch ?? false,
		loop,
		behavior: loopVolumeCurveBehavior ?? 'repeat',
		trimBefore,
		trimAfter,
	});
	if (
		!loop &&
		trimAfter !== undefined &&
		clock.timing.positionAt(clock.outputFrame, null).position >=
			trimAfter - (trimBefore ?? 0)
	) {
		return null;
	}

	return <VideoForPreviewAssertedShowing {...props} clock={clock} />;
};
