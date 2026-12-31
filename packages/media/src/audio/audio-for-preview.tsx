import React, {
	useContext,
	useEffect,
	useLayoutEffect,
	useReducer,
	useRef,
	useState,
} from 'react';
import type {PlaybackRate} from 'remotion';
import type {LogLevel, LoopVolumeCurveBehavior, VolumeProp} from 'remotion';
import {Internals, Audio as RemotionAudio, useBufferState} from 'remotion';
import {MediaPlayer} from '../media-player';
import {useMediaTiming} from '../media-timing';
import {type MediaOnError, callOnErrorAndResolve} from '../on-error';
import {
	initialPreviewPlayerStatus,
	previewPlayerStatusReducer,
} from '../preview-player-status';
import type {MediaRequestInit} from '../request-init';
import {useCommonEffects} from '../use-common-effects';
import {useMediaPlayerMuted} from '../use-media-player-muted';
import {useValidateConstantMediaProps} from '../use-validate-constant-media-props';
import type {ToneFrequency} from '../validate-tone-frequency';
import type {FallbackHtml5AudioProps} from './props';

const {
	useUnsafeVideoConfig,
	SharedAudioContext,
	useMediaVolumeState,
	evaluateVolume,
	warnAboutTooHighVolume,
	usePreload,
	SequenceContext,
	usePlaying,
	useBuffering,
	useMediaAudioState,
} = Internals;

type NewAudioForPreviewProps = {
	readonly clock: ReturnType<typeof useMediaTiming>;
	readonly style: React.CSSProperties | null;
	readonly src: string;
	readonly playbackRate: PlaybackRate;
	readonly logLevel: LogLevel;
	readonly muted: boolean;
	readonly volume: VolumeProp;
	readonly loopVolumeCurveBehavior: LoopVolumeCurveBehavior;
	readonly loop: boolean;
	readonly trimAfter: number | undefined;
	readonly trimBefore: number | undefined;
	readonly name: string | undefined;
	readonly showInTimeline: boolean;
	readonly _remotionInternalStack: string | null;
	readonly disallowFallbackToHtml5Audio: boolean;
	readonly preservePitch: boolean | null;
	readonly toneFrequency: ToneFrequency | undefined;
	readonly audioStreamIndex: number | undefined;
	readonly fallbackHtml5AudioProps: FallbackHtml5AudioProps | undefined;
	readonly onError: MediaOnError | undefined;
	readonly credentials: RequestCredentials | undefined;
	readonly requestInit: MediaRequestInit | undefined;
	readonly setMediaDurationInSeconds: (durationInSeconds: number) => void;
};

const AudioForPreviewAssertedShowing: React.FC<NewAudioForPreviewProps> = ({
	clock,
	src,
	playbackRate,
	logLevel,
	muted,
	volume,
	loopVolumeCurveBehavior,
	loop,
	trimAfter,
	trimBefore,
	name,
	showInTimeline,
	_remotionInternalStack,
	disallowFallbackToHtml5Audio,
	toneFrequency,
	preservePitch,
	audioStreamIndex,
	fallbackHtml5AudioProps,
	onError,
	credentials,
	requestInit,
	setMediaDurationInSeconds,
	style,
}) => {
	const videoConfig = useUnsafeVideoConfig();
	const mediaPlayerRef = useRef<MediaPlayer | null>(null);
	const initialTrimBeforeRef = useRef(trimBefore);
	const initialTrimAfterRef = useRef(trimAfter);
	const [initialRequestInit] = useState(requestInit);

	const [status, dispatchStatus] = useReducer(
		previewPlayerStatusReducer,
		initialPreviewPlayerStatus,
	);
	const [knownDuration, setKnownDuration] = useState<number | null>(null);
	const mediaPlayerReady = status.type === 'ready';
	const shouldFallbackToNativeAudio = status.type === 'fallback';
	const terminalError = status.type === 'failed' ? status.error : null;

	const playing = usePlaying();
	const {playbackRate: globalPlaybackRate} = Internals.usePlaybackRate();
	const preservePitchOnPlayback = useContext(Internals.PlaybackPitchContext);
	const sharedAudioContext = useContext(SharedAudioContext);
	const buffer = useBufferState();

	const [mediaVolume] = useMediaVolumeState();

	const {timing, outputFrame, frame} = clock;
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

	warnAboutTooHighVolume(userPreferredVolume);

	if (!videoConfig) {
		throw new Error('No video config found');
	}

	if (!src) {
		throw new TypeError('No `src` was passed to <NewAudioForPreview>.');
	}

	const parentSequence = useContext(SequenceContext);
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
	const initialToneFrequencyRef = useRef(effectiveToneFrequency);
	const sequenceDurationInFrames = timing.durationInFrames;
	const currentTime = outputFrame / videoConfig.fps;

	const currentTimeRef = useRef(currentTime);
	currentTimeRef.current = currentTime;

	const preloadedSrc = usePreload(src);

	const isPremounting = Boolean(parentSequence?.premounting);
	const isPostmounting = Boolean(parentSequence?.postmounting);
	const sequenceOffset = (parentSequence?.absoluteFrom ?? 0) / videoConfig.fps;
	const audioEnabled = Internals.useAudioEnabled();

	const {isMutedForPlayback: effectiveMuted} = useMediaAudioState({
		muted: muted || audioEnabled === false,
		volume: userPreferredVolume,
		audioEnabled: audioEnabled !== false,
	});
	const mediaPlayerMuted = useMediaPlayerMuted(muted);

	const isPlayerBuffering = useBuffering();
	const initialPlaying = useRef(playing && !isPlayerBuffering);
	const initialIsPremounting = useRef(isPremounting);
	const initialIsPostmounting = useRef(isPostmounting);
	const initialGlobalPlaybackRate = useRef(globalPlaybackRate);
	const initialPlaybackRate = useRef(effectivePlaybackRate);
	const initialMuted = useRef(mediaPlayerMuted);
	const initialVolume = useRef(userPreferredVolume);
	initialMuted.current = mediaPlayerMuted;
	initialVolume.current = userPreferredVolume;
	const initialDurationInFrames = useRef(sequenceDurationInFrames);
	const initialSequenceOffset = useRef(sequenceOffset);
	const onErrorRef = useRef(onError);
	onErrorRef.current = onError;
	const disallowFallbackRef = useRef(disallowFallbackToHtml5Audio);
	disallowFallbackRef.current = disallowFallbackToHtml5Audio;

	// A mute or fade can change whether the player should wait while the
	// source is still opening, before the normal gain updates take effect.
	const audible = !mediaPlayerMuted && userPreferredVolume > 0;
	useLayoutEffect(() => {
		const player = mediaPlayerRef.current;
		if (!player) return;
		// initialize() has already read the initial props. Silence pending audio
		// before releasing playback, including while track metadata is loading.
		if (!mediaPlayerReady) {
			player.setAudioState(mediaPlayerMuted, userPreferredVolume);
		}
	}, [mediaPlayerMuted, mediaPlayerReady, userPreferredVolume]);
	useLayoutEffect(() => {
		mediaPlayerRef.current?.setPauseWhenBuffering(audible);
	}, [audible]);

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
		label: 'AudioForPreview',
	});

	useEffect(() => {
		if (!sharedAudioContext) return;
		if (!sharedAudioContext.audioContext) return;

		const {
			audioContext,
			gainNode,
			audioSyncAnchor,
			scheduleAudioNode,
			unscheduleAudioNode,
		} = sharedAudioContext;

		if (!gainNode) {
			return;
		}

		try {
			const player = new MediaPlayer({
				getLocalFrame: null,
				ramp: rampRef.current,
				src: preloadedSrc,
				logLevel,
				sharedAudioContext: {
					audioContext,
					gainNode,
					audioSyncAnchor,
					scheduleAudioNode,
					unscheduleAudioNode,
				},
				loop,
				trimAfter: initialTrimAfterRef.current,
				trimBefore: initialTrimBeforeRef.current,
				fps: videoConfig.fps,
				canvas: null,
				playbackRate: initialPlaybackRate.current,
				toneFrequency: initialToneFrequencyRef.current,
				audioStreamIndex: audioStreamIndex ?? null,
				debugOverlay: false,
				bufferState: buffer,
				isPostmounting: initialIsPostmounting.current,
				isPremounting: initialIsPremounting.current,
				globalPlaybackRate: initialGlobalPlaybackRate.current,
				durationInFrames: initialDurationInFrames.current,
				onVideoFrameCallback: null,
				playing: initialPlaying.current,
				sequenceOffset: initialSequenceOffset.current,
				credentials,
				requestInit: initialRequestInit,
				tagType: 'audio',
				getEffects: () => [],
				getEffectChainState: () => null,
				maxCanvasSinkFrameSize: null,
				pauseWhenBuffering: !initialMuted.current && initialVolume.current > 0,
				catchUpOnStart: null,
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

			mediaPlayerRef.current = player;

			player
				.initialize(
					currentTimeRef.current,
					initialMuted.current,
					initialVolume.current,
					null,
				)
				.then((result) => {
					if (result.type === 'disposed') {
						return;
					}

					const handleError = (error: Error, fallbackMessage: string) => {
						const [action, errorToUse] = callOnErrorAndResolve({
							hasDynamicTiming: rampRef.current?.dynamic ?? false,
							onError,
							error,
							disallowFallback: disallowFallbackToHtml5Audio,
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
						} else {
							Internals.Log.warn(
								{logLevel, tag: '@remotion/media'},
								fallbackMessage,
							);
							dispatchStatus({type: 'fallback-requested'});
						}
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
							`Cannot decode ${preloadedSrc}, falling back to <Html5Audio>`,
						);
						return;
					}

					if (result.type === 'no-tracks') {
						handleError(
							new Error(`No video or audio tracks found for ${preloadedSrc}.`),
							`No video or audio tracks found for ${preloadedSrc}, falling back to <Html5Audio>`,
						);
						return;
					}

					if (result.type === 'cannot-decode-prores') {
						// ProRes is video-only, so the MediaPlayer never returns this for
						// an audio track. Guard it to keep the union exhaustive.
						throw new Error(
							`Encountered ProRes media for ${preloadedSrc}. But this should never happen, since you used the <Audio> tag. Please report this as a bug.`,
						);
					}

					if (result.type === 'success') {
						dispatchStatus({type: 'init-succeeded'});
						setMediaDurationInSeconds(result.durationInSeconds);
						setKnownDuration(result.durationInSeconds);

						Internals.Log.trace(
							{logLevel, tag: '@remotion/media'},
							`[AudioForPreview] MediaPlayer initialized successfully`,
						);
					}
				})
				.catch((error) => {
					const [action, errorToUse] = callOnErrorAndResolve({
						hasDynamicTiming: rampRef.current?.dynamic ?? false,
						onError,
						error,
						disallowFallback: disallowFallbackToHtml5Audio,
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
					} else {
						Internals.Log.error(
							{logLevel, tag: '@remotion/media'},
							'[AudioForPreview] Failed to initialize MediaPlayer',
							error,
						);
						dispatchStatus({type: 'fallback-requested'});
					}
				});
		} catch (error) {
			const [action, errorToUse] = callOnErrorAndResolve({
				hasDynamicTiming: rampRef.current?.dynamic ?? false,
				error: error as Error,
				onError,
				disallowFallback: disallowFallbackToHtml5Audio,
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
					'[AudioForPreview] MediaPlayer initialization failed',
					errorToUse,
				);
				dispatchStatus({type: 'fallback-requested'});
			}
		}

		return () => {
			if (mediaPlayerRef.current) {
				Internals.Log.trace(
					{logLevel, tag: '@remotion/media'},
					`[AudioForPreview] Disposing MediaPlayer`,
				);
				mediaPlayerRef.current.dispose();
				mediaPlayerRef.current = null;
			}

			dispatchStatus({type: 'reset'});
		};
	}, [
		preloadedSrc,
		logLevel,
		sharedAudioContext,
		loop,
		videoConfig.fps,
		audioStreamIndex,
		disallowFallbackToHtml5Audio,
		buffer,
		onError,
		credentials,
		initialRequestInit,
		setMediaDurationInSeconds,
	]);

	if (terminalError) {
		throw terminalError;
	}

	if (
		shouldFallbackToNativeAudio &&
		!disallowFallbackToHtml5Audio &&
		typeof playbackRate === 'number' &&
		typeof toneFrequency !== 'function'
	) {
		return (
			<RemotionAudio
				src={src}
				muted={effectiveMuted}
				volume={volume}
				startFrom={trimBefore}
				endAt={trimAfter}
				playbackRate={playbackRate}
				loopVolumeCurveBehavior={loopVolumeCurveBehavior}
				name={name}
				loop={loop}
				showInTimeline={showInTimeline}
				style={style ?? undefined}
				_remotionInternalStack={_remotionInternalStack ?? undefined}
				toneFrequency={toneFrequency}
				audioStreamIndex={audioStreamIndex}
				pauseWhenBuffering={fallbackHtml5AudioProps?.pauseWhenBuffering}
				crossOrigin={fallbackHtml5AudioProps?.crossOrigin}
				{...fallbackHtml5AudioProps}
				preservePitch={
					fallbackHtml5AudioProps?.preservePitch ?? preservePitch ?? true
				}
			/>
		);
	}

	return null;
};

type InnerAudioProps = {
	readonly style: React.CSSProperties | null;
	readonly loop?: boolean;
	readonly src: string;
	readonly logLevel?: LogLevel;
	readonly muted?: boolean;
	readonly name?: string | undefined;
	readonly volume?: VolumeProp;
	readonly loopVolumeCurveBehavior?: LoopVolumeCurveBehavior;
	readonly playbackRate?: PlaybackRate;
	// Props we ignore but are passed from old usage
	readonly _remotionInternalNativeLoopPassed?: boolean;
	readonly shouldPreMountAudioTags?: boolean;
	readonly onNativeError?: React.ReactEventHandler<HTMLAudioElement>;
	readonly onDuration?: (src: string, durationInSeconds: number) => void;
	readonly pauseWhenBuffering?: boolean;
	readonly _remotionInternalNeedsDurationCalculation?: boolean;
	readonly showInTimeline?: boolean;
	readonly trimAfter?: number | undefined;
	readonly trimBefore?: number | undefined;
	readonly _remotionInternalStack: string | null;
	readonly disallowFallbackToHtml5Audio?: boolean;
	readonly preservePitch: boolean | null;
	readonly toneFrequency?: ToneFrequency;
	readonly audioStreamIndex?: number;
	readonly fallbackHtml5AudioProps?: FallbackHtml5AudioProps;
	readonly onError?: MediaOnError;
	readonly credentials?: RequestCredentials;
	readonly requestInit?: MediaRequestInit;
	readonly setMediaDurationInSeconds?: (durationInSeconds: number) => void;
};

export const AudioForPreview: React.FC<InnerAudioProps> = ({
	loop = false,
	src,
	logLevel,
	muted,
	name,
	volume,
	loopVolumeCurveBehavior,
	playbackRate = 1,
	trimAfter,
	trimBefore,
	showInTimeline,
	_remotionInternalStack,
	disallowFallbackToHtml5Audio,
	toneFrequency,
	preservePitch,
	audioStreamIndex,
	fallbackHtml5AudioProps,
	onError,
	credentials,
	requestInit,
	setMediaDurationInSeconds,
	style,
}) => {
	const preloadedSrc = usePreload(src);

	const defaultLogLevel = Internals.useLogLevel();
	useValidateConstantMediaProps({
		component: 'Audio',
		src,
		props: {
			playbackRate,
			toneFrequency: toneFrequency ?? 1,
			preservePitch,
			loopVolumeCurveBehavior: loopVolumeCurveBehavior ?? 'repeat',
		},
	});

	const clock = useMediaTiming({
		component: 'Audio',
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

	if (!setMediaDurationInSeconds) {
		throw new Error('setMediaDurationInSeconds is required');
	}

	return (
		<AudioForPreviewAssertedShowing
			clock={clock}
			audioStreamIndex={audioStreamIndex}
			src={preloadedSrc}
			playbackRate={playbackRate}
			logLevel={logLevel ?? defaultLogLevel}
			muted={muted ?? false}
			volume={volume ?? 1}
			loopVolumeCurveBehavior={loopVolumeCurveBehavior ?? 'repeat'}
			loop={loop}
			trimAfter={trimAfter}
			trimBefore={trimBefore}
			name={name}
			showInTimeline={showInTimeline ?? true}
			_remotionInternalStack={_remotionInternalStack}
			disallowFallbackToHtml5Audio={disallowFallbackToHtml5Audio ?? false}
			toneFrequency={toneFrequency}
			preservePitch={preservePitch}
			onError={onError}
			credentials={credentials}
			requestInit={requestInit}
			fallbackHtml5AudioProps={fallbackHtml5AudioProps}
			setMediaDurationInSeconds={setMediaDurationInSeconds}
			style={style}
		/>
	);
};
