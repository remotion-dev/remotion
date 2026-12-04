import type {SyntheticEvent} from 'react';
import {useCallback, useContext, useMemo, useRef} from 'react';
import {Internals, useRemotionEnvironment} from 'remotion';
import {PlayerEventEmitterContext} from './emitter-context.js';
import type {PlayerEmitter} from './event-emitter.js';
import {PlaybackRangeContext} from './playback-range-context.js';

export type UsePlayerMethods = {
	frameBack: (frames: number) => void;
	frameForward: (frames: number) => void;
	emitter: PlayerEmitter;
	play: (e?: SyntheticEvent | PointerEvent) => void;
	playAsAutoPlay: () => void;
	pause: () => void;
	pauseAndReturnToPlayStart: () => void;
	seek: (newFrame: number) => void;
	getCurrentFrame: () => number;
	isPlaying: () => boolean;
	isBuffering: () => boolean;
	toggle: (e?: SyntheticEvent | PointerEvent) => void;
};

export const usePlayerMethods = (): UsePlayerMethods => {
	const seekFrame = Internals.Timeline.useTimelineSeekFrame();
	const {
		setPlaying,
		frameRef,
		audioAndVideoTags,
		isPlaying: readIsPlaying,
		isBuffering,
	} = useContext(Internals.SetTimelineContext);
	const audioContext = useContext(Internals.SharedAudioContext);
	const audioTagsContext = useContext(Internals.SharedAudioTagsContext);
	const {playerMuted, mediaVolume} = useContext(Internals.MediaVolumeContext);
	const muted = playerMuted || mediaVolume === 0;
	const environment = useRemotionEnvironment();
	const video = Internals.useVideo();
	const videoId = video?.id ?? null;
	const videoDurationInFrames = video?.durationInFrames ?? null;
	const config = Internals.useUnsafeVideoConfig();
	const {inFrame, outFrame} = useContext(PlaybackRangeContext);
	const playbackRate =
		useContext(Internals.PlaybackRateContext)?.playbackRate ?? 1;
	const emitter = useContext(PlayerEventEmitterContext);
	const playStart = useRef(0);
	const fallbackFrame = useRef<number | null>(null);
	const nextPlayIsAutoPlayAttempt = useRef(false);

	if (!emitter) {
		throw new TypeError('Expected Player event emitter context');
	}

	const getCurrentFrame = useCallback(() => {
		if (videoId === null || videoDurationInFrames === null) {
			return (
				fallbackFrame.current ??
				(typeof window === 'undefined'
					? 0
					: (window.remotion_initialFrame ?? 0))
			);
		}

		const unclamped =
			frameRef.current[videoId] ??
			(environment.isPlayer
				? 0
				: Internals.Timeline.getFrameForComposition(videoId));

		return Internals.Timeline.clampFrameToCompositionRange(
			unclamped,
			videoDurationInFrames,
		);
	}, [environment.isPlayer, frameRef, videoId, videoDurationInFrames]);

	const seek = useCallback(
		(newFrame: number) => {
			const frameToSeekTo = config
				? Internals.TimelinePosition.clampFrameToCompositionRange(
						newFrame,
						config.durationInFrames,
					)
				: Math.max(0, newFrame);

			fallbackFrame.current = frameToSeekTo;

			if (video?.id) {
				seekFrame((currentFrames) =>
					currentFrames[video.id] === frameToSeekTo
						? currentFrames
						: {...currentFrames, [video.id]: frameToSeekTo},
				);
				if (frameRef.current[video.id] !== frameToSeekTo) {
					frameRef.current = {
						...frameRef.current,
						[video.id]: frameToSeekTo,
					};
				}
			}

			emitter.dispatchSeek(frameToSeekTo);
		},
		[config, emitter, frameRef, seekFrame, video?.id],
	);

	const play = useCallback(
		(e?: SyntheticEvent | PointerEvent) => {
			const isAutoPlayAttempt = nextPlayIsAutoPlayAttempt.current;
			nextPlayIsAutoPlayAttempt.current = false;
			if (readIsPlaying()) {
				return;
			}

			const rangeStart = inFrame ?? 0;
			const rangeEnd = outFrame ?? (config?.durationInFrames ?? 1) - 1;
			const reverse = playbackRate < 0;
			if (getCurrentFrame() === (reverse ? rangeStart : rangeEnd)) {
				seek(reverse ? rangeEnd : rangeStart);
			}

			if (!muted) {
				// The Player moves its audio sync anchor once playing starts, and
				// clips reschedule their audio against that new anchor.
				if (isAutoPlayAttempt) {
					audioContext?.resumeAsAutoPlay({anchorMovesNext: true});
				} else {
					audioContext?.resume({anchorMovesNext: true});
				}

				/**
				 * Play silent audio tags to warm them up for autoplay
				 */
				if (audioTagsContext && audioTagsContext.numberOfAudioTags > 0 && e) {
					audioTagsContext.playAllAudios();
				}
			}

			/**
			 * Play audios and videos directly here so they can benefit from
			 * being triggered by a click
			 */
			audioAndVideoTags.current.forEach((tag) =>
				tag.play('player play() was called and playing audio from a click'),
			);

			setPlaying(true);
			playStart.current = getCurrentFrame();
			emitter.dispatchPlay();
		},
		[
			audioAndVideoTags,
			audioContext,
			audioTagsContext,
			config?.durationInFrames,
			inFrame,
			outFrame,
			playbackRate,
			emitter,
			getCurrentFrame,
			muted,
			readIsPlaying,
			seek,
			setPlaying,
		],
	);
	const playAsAutoPlay = useCallback(() => {
		nextPlayIsAutoPlayAttempt.current = true;
		play();
	}, [play]);

	const pause = useCallback(() => {
		if (readIsPlaying()) {
			setPlaying(false);

			emitter.dispatchPause();
			audioContext?.suspend();
		}
	}, [audioContext, emitter, readIsPlaying, setPlaying]);

	const pauseAndReturnToPlayStart = useCallback(() => {
		if (readIsPlaying()) {
			setPlaying(false);
			fallbackFrame.current = playStart.current;
			if (config) {
				seekFrame((currentFrames) => ({
					...currentFrames,
					[config.id]: playStart.current,
				}));
				frameRef.current = {
					...frameRef.current,
					[config.id]: playStart.current,
				};
				emitter.dispatchPause();
			}
		}
	}, [config, emitter, frameRef, readIsPlaying, setPlaying, seekFrame]);

	const lastFrame = (config?.durationInFrames ?? 1) - 1;

	const frameBack = useCallback(
		(frames: number) => {
			if (!videoId) {
				return null;
			}

			if (readIsPlaying()) {
				return;
			}

			const previousFrame =
				frameRef.current[videoId] ?? window.remotion_initialFrame ?? 0;
			const newFrame = Math.max(0, previousFrame - frames);
			if (previousFrame === newFrame) {
				return;
			}

			seekFrame((currentFrames) =>
				currentFrames[videoId] === newFrame
					? currentFrames
					: {...currentFrames, [videoId]: newFrame},
			);
			frameRef.current = {
				...frameRef.current,
				[videoId]: newFrame,
			};
		},
		[frameRef, readIsPlaying, seekFrame, videoId],
	);

	const frameForward = useCallback(
		(frames: number) => {
			if (!videoId) {
				return null;
			}

			if (readIsPlaying()) {
				return;
			}

			const previousFrame =
				frameRef.current[videoId] ?? window.remotion_initialFrame ?? 0;
			const newFrame = Math.min(lastFrame, previousFrame + frames);
			if (previousFrame === newFrame) {
				return;
			}

			seekFrame((currentFrames) =>
				currentFrames[videoId] === newFrame
					? currentFrames
					: {...currentFrames, [videoId]: newFrame},
			);
			frameRef.current = {
				...frameRef.current,
				[videoId]: newFrame,
			};
		},
		[frameRef, lastFrame, readIsPlaying, seekFrame, videoId],
	);

	const toggle = useCallback(
		(e?: SyntheticEvent | PointerEvent) => {
			if (readIsPlaying()) {
				pause();
			} else {
				play(e);
			}
		},
		[pause, play, readIsPlaying],
	);

	return useMemo(() => {
		return {
			frameBack,
			frameForward,
			emitter,
			play,
			playAsAutoPlay,
			pause,
			seek,
			getCurrentFrame,
			isPlaying: readIsPlaying,
			isBuffering,
			pauseAndReturnToPlayStart,
			toggle,
		};
	}, [
		emitter,
		frameBack,
		frameForward,
		getCurrentFrame,
		readIsPlaying,
		pause,
		pauseAndReturnToPlayStart,
		play,
		playAsAutoPlay,
		isBuffering,
		seek,
		toggle,
	]);
};
