import type {MouseEventHandler, SyntheticEvent} from 'react';
import React, {
	Suspense,
	forwardRef,
	useCallback,
	useContext,
	useEffect,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
} from 'react';
import type {CurrentScaleContextType} from 'remotion';
import {Internals} from 'remotion';
import type {BrowserMediaControlsBehavior} from './browser-mediasession.js';
import type {
	BufferIndicatorEvent,
	BufferIndicatorState,
} from './buffer-indicator-state.js';
import {reduceBufferIndicator} from './buffer-indicator-state.js';
import {
	calculateCanvasTransformation,
	calculateContainerStyle,
	calculateOuter,
	calculateOuterStyle,
} from './calculate-scale.js';
import {
	CanvasContentContext,
	CanvasOverlayContext,
} from './canvas-overlay-context.js';
import {ErrorBoundary} from './error-boundary.js';
import {RenderWarningIfBlacklist} from './license-blacklist.js';
import type {RenderMuteButton} from './MediaVolumeSlider.js';
import {PlaybackRangeContext} from './playback-range-context.js';
import {playerCssClassname} from './player-css-classname.js';
import type {
	PlayerMethods,
	PlayerRef,
	RenderCustomControls,
} from './player-methods.js';
import type {
	RenderFullscreenButton,
	RenderPlayPauseButton,
} from './PlayerControls.js';
import {Controls} from './PlayerControls.js';
import type {RenderVolumeSlider} from './render-volume-slider.js';
import {usePlayback} from './use-playback.js';
import {usePlayerMethods} from './use-player-methods.js';
import {IS_NODE} from './utils/is-node.js';
import {useClickPreventionOnDoubleClick} from './utils/use-click-prevention-on-double-click.js';
import {useElementSize} from './utils/use-element-size.js';

export type ErrorFallback = (info: {error: Error}) => React.ReactNode;
export type RenderLoading = (canvas: {
	height: number;
	width: number;
	isBuffering: boolean;
}) => React.ReactNode;
export type RenderPoster = RenderLoading;
export type PosterFillMode = 'player-size' | 'composition-size';
const reactVersion = React.version.split('.')[0];
if (reactVersion === '0') {
	throw new Error(
		`Version ${reactVersion} of "react" is not supported by Remotion`,
	);
}

const doesReactVersionSupportSuspense = parseInt(reactVersion, 10) >= 18;

const PlayerUI: React.ForwardRefRenderFunction<
	PlayerRef,
	{
		readonly controls: boolean;
		readonly loop: boolean;
		readonly autoPlay: boolean;
		readonly allowFullscreen: boolean;
		readonly inputProps: Record<string, unknown>;
		readonly showVolumeControls: boolean;
		readonly style?: React.CSSProperties;
		readonly clickToPlay: boolean;
		readonly doubleClickToFullscreen: boolean;
		readonly spaceKeyToPlayOrPause: boolean;
		readonly errorFallback: ErrorFallback;
		readonly renderingOwner: object | null;
		readonly isReplacingComponent: boolean;
		readonly playbackRate: number;
		readonly renderLoading: RenderLoading | undefined;
		readonly renderPoster: RenderPoster | undefined;
		readonly className: string | undefined;
		readonly moveToBeginningWhenEnded: boolean;
		readonly showPosterWhenPaused: boolean;
		readonly showPosterWhenEnded: boolean;
		readonly showPosterWhenUnplayed: boolean;
		readonly showPosterWhenBuffering: boolean;
		readonly showPosterWhenBufferingAndPaused: boolean;
		readonly initiallyShowControls: number | boolean;
		readonly renderPlayPauseButton: RenderPlayPauseButton | null;
		readonly renderFullscreen: RenderFullscreenButton | null;
		readonly renderMuteButton: RenderMuteButton | null;
		readonly renderVolumeSlider: RenderVolumeSlider | null;
		readonly renderCustomControls: RenderCustomControls | null;
		readonly alwaysShowControls: boolean;
		readonly showPlaybackRateControl: boolean | number[];
		readonly posterFillMode: PosterFillMode;
		readonly bufferStateDelayInMilliseconds: number;
		readonly hideControlsWhenPointerDoesntMove: boolean | number;
		readonly overflowVisible: boolean;
		readonly browserMediaControlsBehavior: BrowserMediaControlsBehavior;
		readonly overrideInternalClassName: string | undefined;
		readonly noSuspense: boolean;
	}
> = (
	{
		controls,
		style,
		loop,
		autoPlay,
		allowFullscreen,
		inputProps,
		clickToPlay,
		showVolumeControls,
		doubleClickToFullscreen,
		spaceKeyToPlayOrPause,
		errorFallback,
		renderingOwner,
		isReplacingComponent,
		playbackRate,
		renderLoading,
		renderPoster,
		className,
		moveToBeginningWhenEnded,
		showPosterWhenUnplayed,
		showPosterWhenEnded,
		showPosterWhenPaused,
		showPosterWhenBuffering,
		showPosterWhenBufferingAndPaused,
		initiallyShowControls,
		renderFullscreen: renderFullscreenButton,
		renderPlayPauseButton,
		renderMuteButton,
		renderVolumeSlider,
		renderCustomControls,
		alwaysShowControls,
		showPlaybackRateControl,
		posterFillMode,
		bufferStateDelayInMilliseconds,
		hideControlsWhenPointerDoesntMove,
		overflowVisible,
		browserMediaControlsBehavior,
		overrideInternalClassName,
		noSuspense,
	},
	ref,
) => {
	const {inFrame, outFrame} = useContext(PlaybackRangeContext);
	const config = Internals.useUnsafeVideoConfig();
	const video = Internals.useVideo();
	const container = useRef<HTMLDivElement>(null);
	const canvasSize = useElementSize(container, {
		triggerOnWindowResize: false,
		shouldApplyCssTransforms: false,
	});

	const [hasPausedToResume, setHasPausedToResume] = useState(false);
	const [shouldAutoplay, setShouldAutoPlay] = useState(autoPlay);
	const [isFullscreen, setIsFullscreen] = useState(() => false);
	const [seeking, setSeeking] = useState(false);
	const [hasPlayed, setHasPlayed] = useState(false);

	const supportsFullScreen = useMemo(() => {
		if (typeof document === 'undefined') {
			return false;
		}

		return Boolean(
			document.fullscreenEnabled ||
			// @ts-expect-error Types not defined
			document.webkitFullscreenEnabled,
		);
	}, []);

	const player = usePlayerMethods();
	const playing = Internals.usePlaying();
	const frame = Internals.Timeline.useTimelinePosition();

	const play = useCallback(
		(e?: SyntheticEvent | PointerEvent) => {
			if (player.isPlaying()) {
				return;
			}

			setHasPlayed(true);
			player.play(e);
		},
		[player],
	);

	const [playerMuted, setPlayerMuted] = Internals.usePlayerMutedState();
	const [mediaVolume, setMediaVolume] = Internals.useMediaVolumeState();
	const canvasOverlay = useContext(CanvasOverlayContext);
	const canvasContentRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		player.emitter.dispatchVolumeChange(mediaVolume);
	}, [player.emitter, mediaVolume]);

	const isMuted = playerMuted || mediaVolume === 0;
	useEffect(() => {
		player.emitter.dispatchMuteChange({
			isMuted,
		});
	}, [player.emitter, isMuted]);

	usePlayback({
		loop,
		playbackRate,
		moveToBeginningWhenEnded,
		inFrame,
		outFrame,
		getCurrentFrame: player.getCurrentFrame,
		browserMediaControlsBehavior,
		muted: isMuted,
	});

	useEffect(() => {
		if (hasPausedToResume && !playing) {
			setHasPausedToResume(false);
			play();
		}
	}, [hasPausedToResume, play, playing]);

	useEffect(() => {
		const {current} = container;

		if (!current) {
			return;
		}

		const onFullscreenChange = () => {
			const newValue =
				document.fullscreenElement === current ||
				// @ts-expect-error Types not defined
				document.webkitFullscreenElement === current;

			setIsFullscreen(newValue);
		};

		document.addEventListener('fullscreenchange', onFullscreenChange);
		document.addEventListener('webkitfullscreenchange', onFullscreenChange);
		return () => {
			document.removeEventListener('fullscreenchange', onFullscreenChange);
			document.removeEventListener(
				'webkitfullscreenchange',
				onFullscreenChange,
			);
		};
	}, []);

	const toggle = useCallback(
		(e?: SyntheticEvent | PointerEvent) => {
			if (player.isPlaying()) {
				player.pause();
			} else {
				play(e);
			}
		},
		[play, player],
	);

	const requestFullscreen = useCallback(() => {
		if (!allowFullscreen) {
			throw new Error('allowFullscreen is false');
		}

		if (!supportsFullScreen) {
			throw new Error('Browser doesnt support fullscreen');
		}

		if (!container.current) {
			throw new Error('No player ref found');
		}

		// @ts-expect-error Types not defined
		if (container.current.webkitRequestFullScreen) {
			// @ts-expect-error Types not defined
			container.current.webkitRequestFullScreen();
		} else {
			container.current.requestFullscreen();
		}
	}, [allowFullscreen, supportsFullScreen]);

	const exitFullscreen = useCallback(() => {
		// @ts-expect-error Types not defined
		if (document.webkitExitFullscreen) {
			// @ts-expect-error Types not defined
			document.webkitExitFullscreen();
		} else {
			document.exitFullscreen();
		}
	}, []);

	useEffect(() => {
		const {current} = container;
		if (!current) {
			return;
		}

		const fullscreenChange = () => {
			const element =
				// @ts-expect-error Types not defined
				document.webkitFullscreenElement ??
				// defined
				document.fullscreenElement;

			if (element && element === container.current) {
				player.emitter.dispatchFullscreenChange({
					isFullscreen: true,
				});
			} else {
				player.emitter.dispatchFullscreenChange({
					isFullscreen: false,
				});
			}
		};

		current.addEventListener('webkitfullscreenchange', fullscreenChange);
		current.addEventListener('fullscreenchange', fullscreenChange);

		return () => {
			current.removeEventListener('webkitfullscreenchange', fullscreenChange);
			current.removeEventListener('fullscreenchange', fullscreenChange);
		};
	}, [player.emitter]);

	const durationInFrames = config?.durationInFrames ?? 1;

	const layout = useMemo(() => {
		if (!config || !canvasSize) {
			return null;
		}

		return calculateCanvasTransformation({
			canvasSize,
			compositionHeight: config.height,
			compositionWidth: config.width,
			previewSize: 'auto',
		});
	}, [canvasSize, config]);

	const scale = layout?.scale ?? 1;
	const canvasContent = useMemo(
		() => ({rootRef: canvasContentRef, scale}),
		[scale],
	);
	const initialScaleIgnored = useRef(false);

	useEffect(() => {
		if (!initialScaleIgnored.current) {
			initialScaleIgnored.current = true;
			return;
		}

		player.emitter.dispatchScaleChange(scale);
	}, [player.emitter, scale]);

	const {subscribeBuffering, isBuffering} = useContext(
		Internals.SetTimelineContext,
	);
	const [bufferIndicator, setBufferIndicator] = useState<BufferIndicatorState>({
		type: 'idle',
	});
	const showBufferIndicator = bufferIndicator.type === 'showing';

	useEffect(() => {
		let current: BufferIndicatorState = {type: 'idle'};
		let timeout: ReturnType<typeof setTimeout> | null = null;

		const dispatch = (event: BufferIndicatorEvent) => {
			const {state: next, effect} = reduceBufferIndicator(current, event);
			if (effect === 'start-timer') {
				timeout = setTimeout(() => {
					timeout = null;
					dispatch({type: 'delay-elapsed'});
				}, bufferStateDelayInMilliseconds);
			} else if (effect === 'clear-timer' && timeout !== null) {
				clearTimeout(timeout);
				timeout = null;
			}

			if (next.type !== current.type) {
				current = next;
				setBufferIndicator(next);
			}
		};

		const unsubscribe = subscribeBuffering((state) => {
			dispatch(
				state.buffering
					? {
							type: 'buffer-start',
							delayInMilliseconds: bufferStateDelayInMilliseconds,
						}
					: {type: 'buffer-end'},
			);
		});

		if (isBuffering()) {
			dispatch({
				type: 'buffer-start',
				delayInMilliseconds: bufferStateDelayInMilliseconds,
			});
		}

		return () => {
			unsubscribe();
			if (timeout !== null) {
				clearTimeout(timeout);
			}

			setBufferIndicator({type: 'idle'});
		};
	}, [bufferStateDelayInMilliseconds, isBuffering, subscribeBuffering]);

	useImperativeHandle(ref, () => {
		const methods: PlayerMethods = {
			play,
			pause: () => {
				// If, after .seek()-ing, the player was explicitly paused, we don't resume
				setHasPausedToResume(false);
				player.pause();
			},
			toggle,
			getContainerNode: () => container.current,
			getCurrentFrame: player.getCurrentFrame,
			isPlaying: player.isPlaying,
			seekTo: (f) => {
				const lastFrame = durationInFrames - 1;
				const frameToSeekTo = Math.max(0, Math.min(lastFrame, f));

				// continue playing after seeking if the player was playing before
				if (player.isPlaying()) {
					const pauseToResume = frameToSeekTo !== lastFrame || loop;
					setHasPausedToResume(pauseToResume);
					player.pause();
				}

				player.seek(frameToSeekTo);

				if (
					frameToSeekTo === lastFrame &&
					!loop &&
					player.getCurrentFrame() === lastFrame &&
					!player.isPlaying()
				) {
					player.emitter.dispatchEnded();
				}
			},
			isFullscreen: () => {
				const {current} = container;
				if (!current) {
					return false;
				}

				return (
					document.fullscreenElement === current ||
					// @ts-expect-error Types not defined
					document.webkitFullscreenElement === current
				);
			},
			requestFullscreen,
			exitFullscreen,
			getVolume: () => {
				if (playerMuted) {
					return 0;
				}

				return mediaVolume;
			},
			setVolume: (vol: number) => {
				if (typeof vol !== 'number') {
					throw new TypeError(
						`setVolume() takes a number, got value of type ${typeof vol}`,
					);
				}

				if (isNaN(vol)) {
					throw new TypeError(
						`setVolume() got a number that is NaN. Volume must be between 0 and 1.`,
					);
				}

				if (vol < 0 || vol > 1) {
					throw new TypeError(
						`setVolume() got a number that is out of range. Must be between 0 and 1, got ${vol}`,
					);
				}

				setMediaVolume(vol);
			},
			isMuted: () => isMuted,
			mute: () => {
				setPlayerMuted(true);
			},
			unmute: () => {
				setPlayerMuted(false);
			},
			getScale: () => scale,
			pauseAndReturnToPlayStart: () => {
				player.pauseAndReturnToPlayStart();
			},
		};
		return Object.assign(player.emitter, methods);
	}, [
		durationInFrames,
		exitFullscreen,
		loop,
		playerMuted,
		isMuted,
		mediaVolume,
		player,
		play,
		requestFullscreen,
		setPlayerMuted,
		setMediaVolume,
		toggle,
		scale,
	]);

	const VideoComponent = video?.component;
	const composition = useMemo(
		() =>
			VideoComponent ? (
				<VideoComponent {...video?.props} {...inputProps} />
			) : null,
		[VideoComponent, video?.props, inputProps],
	);

	const outerStyle: React.CSSProperties = useMemo(() => {
		return calculateOuterStyle({
			canvasSize,
			config,
			style,
			overflowVisible,
			layout,
		});
	}, [canvasSize, config, layout, overflowVisible, style]);

	const outer = useMemo(() => {
		return calculateOuter({config, layout, scale, overflowVisible});
	}, [config, layout, overflowVisible, scale]);

	const containerStyle: React.CSSProperties = useMemo(() => {
		return calculateContainerStyle({
			config,
			layout,
			scale,
			overflowVisible,
		});
	}, [config, layout, overflowVisible, scale]);

	const playerPause = player.pause;
	const playerDispatchError = player.emitter.dispatchError;

	const onError = useCallback(
		(error: Error) => {
			playerPause();
			// Pay attention to `this context`
			playerDispatchError(error);
		},
		[playerDispatchError, playerPause],
	);

	const onFullscreenButtonClick: MouseEventHandler<HTMLButtonElement> =
		useCallback(
			(e) => {
				e.stopPropagation();
				requestFullscreen();
			},
			[requestFullscreen],
		);

	const onExitFullscreenButtonClick: MouseEventHandler<HTMLButtonElement> =
		useCallback(
			(e) => {
				e.stopPropagation();
				exitFullscreen();
			},
			[exitFullscreen],
		);

	const onSingleClick = useCallback(
		(e: SyntheticEvent<Element, PointerEvent> | PointerEvent) => {
			const rightClick =
				e instanceof MouseEvent ? e.button === 2 : e.nativeEvent.button;
			if (rightClick) {
				return;
			}

			toggle(e);
		},
		[toggle],
	);

	const onSeekStart = useCallback(() => {
		setSeeking(true);
	}, []);

	const onSeekEnd = useCallback(() => {
		setSeeking(false);
	}, []);

	const onDoubleClick = useCallback(() => {
		if (isFullscreen) {
			exitFullscreen();
		} else {
			requestFullscreen();
		}
	}, [exitFullscreen, isFullscreen, requestFullscreen]);

	const {handlePointerDown, handleDoubleClick} =
		useClickPreventionOnDoubleClick(
			onSingleClick,
			onDoubleClick,
			doubleClickToFullscreen && allowFullscreen && supportsFullScreen,
		);

	useEffect(() => {
		if (shouldAutoplay) {
			setHasPlayed(true);
			player.playAsAutoPlay();
			setShouldAutoPlay(false);
		}
	}, [player, shouldAutoplay]);

	const loadingMarkup = useMemo(() => {
		return renderLoading
			? renderLoading({
					height: outerStyle.height as number,
					width: outerStyle.width as number,
					isBuffering: showBufferIndicator,
				})
			: null;
	}, [outerStyle.height, outerStyle.width, renderLoading, showBufferIndicator]);

	const currentScale: CurrentScaleContextType = useMemo(() => {
		return {
			type: 'scale',
			scale,
		};
	}, [scale]);

	if (!config) {
		return null;
	}

	const poster = renderPoster
		? renderPoster({
				height:
					posterFillMode === 'player-size'
						? (outerStyle.height as number)
						: config.height,
				width:
					posterFillMode === 'player-size'
						? (outerStyle.width as number)
						: config.width,
				isBuffering: showBufferIndicator,
			})
		: null;

	if (poster === undefined) {
		throw new TypeError(
			'renderPoster() must return a React element, but undefined was returned',
		);
	}

	const shouldShowPoster =
		poster &&
		[
			showPosterWhenPaused && !playing && !seeking,
			showPosterWhenEnded && frame === durationInFrames - 1 && !playing,
			showPosterWhenUnplayed && !hasPlayed && !playing,
			showPosterWhenBuffering && showBufferIndicator && playing,
			showPosterWhenBufferingAndPaused && showBufferIndicator && !playing,
		].some(Boolean);

	const {left, top, width, height, ...outerWithoutScale} = outer;

	const content = (
		<>
			<div
				style={outer}
				onPointerDown={clickToPlay ? handlePointerDown : undefined}
				onDoubleClick={doubleClickToFullscreen ? handleDoubleClick : undefined}
			>
				<div
					ref={canvasContentRef}
					style={containerStyle}
					className={playerCssClassname(overrideInternalClassName)}
				>
					{composition ? (
						<ErrorBoundary
							onError={onError}
							errorFallback={errorFallback}
							renderingOwner={renderingOwner}
							isReplacingComponent={isReplacingComponent}
						>
							<Internals.CurrentScaleContext.Provider value={currentScale}>
								<CanvasOverlayContext.Provider value={null}>
									{composition}
								</CanvasOverlayContext.Provider>
							</Internals.CurrentScaleContext.Provider>
						</ErrorBoundary>
					) : null}
					{shouldShowPoster && posterFillMode === 'composition-size' ? (
						<div
							style={{
								...outerWithoutScale,
								width: config.width,
								height: config.height,
							}}
							onPointerDown={clickToPlay ? handlePointerDown : undefined}
							onDoubleClick={
								doubleClickToFullscreen ? handleDoubleClick : undefined
							}
						>
							{poster}
						</div>
					) : null}
				</div>
				<RenderWarningIfBlacklist />
				<CanvasContentContext.Provider value={canvasContent}>
					{canvasOverlay}
				</CanvasContentContext.Provider>
			</div>
			{shouldShowPoster && posterFillMode === 'player-size' ? (
				<div
					style={outer}
					onPointerDown={clickToPlay ? handlePointerDown : undefined}
					onDoubleClick={
						doubleClickToFullscreen ? handleDoubleClick : undefined
					}
				>
					{poster}
				</div>
			) : null}
			{controls ? (
				<Controls
					fps={config.fps}
					playing={playing}
					toggle={toggle}
					durationInFrames={config.durationInFrames}
					containerRef={container}
					onFullscreenButtonClick={onFullscreenButtonClick}
					isFullscreen={isFullscreen}
					allowFullscreen={allowFullscreen}
					showVolumeControls={showVolumeControls}
					onExitFullscreenButtonClick={onExitFullscreenButtonClick}
					spaceKeyToPlayOrPause={spaceKeyToPlayOrPause}
					onSeekEnd={onSeekEnd}
					onSeekStart={onSeekStart}
					inFrame={inFrame}
					outFrame={outFrame}
					initiallyShowControls={initiallyShowControls}
					canvasSize={canvasSize}
					renderFullscreenButton={renderFullscreenButton}
					renderPlayPauseButton={renderPlayPauseButton}
					alwaysShowControls={alwaysShowControls}
					showPlaybackRateControl={showPlaybackRateControl}
					buffering={showBufferIndicator}
					hideControlsWhenPointerDoesntMove={hideControlsWhenPointerDoesntMove}
					onDoubleClick={
						doubleClickToFullscreen ? handleDoubleClick : undefined
					}
					onPointerDown={
						clickToPlay
							? (handlePointerDown as (
									e: SyntheticEvent<Element, Event> | PointerEvent,
								) => void)
							: undefined
					}
					renderMuteButton={renderMuteButton}
					renderVolumeSlider={renderVolumeSlider}
					renderCustomControls={renderCustomControls}
				/>
			) : null}
		</>
	);
	if (noSuspense || (IS_NODE && !doesReactVersionSupportSuspense)) {
		return (
			<div ref={container} style={outerStyle} className={className}>
				{content}
			</div>
		);
	}

	return (
		<div ref={container} style={outerStyle} className={className}>
			<Suspense fallback={loadingMarkup}>{content}</Suspense>
		</div>
	);
};

export default forwardRef(PlayerUI);
