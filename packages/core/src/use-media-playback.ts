import type {RefObject} from 'react';
import {useCallback, useContext, useRef} from 'react';
import {Html5MediaTrimContext} from './audio/use-audio-frame.js';
import {useBufferUntilFirstFrame} from './buffer-until-first-frame.js';
import {getMediaSyncAction} from './get-media-sync-action.js';
import {useLogLevel, useMountTime} from './log-level-context.js';
import {Log} from './log.js';
import {useCurrentTimeOfMediaTag} from './media-tag-current-time-timestamp.js';
import {playAndHandleNotAllowedError} from './play-and-handle-not-allowed-error.js';
import {playbackLogging} from './playback-logging.js';
import {seek} from './seek.js';
import {SequenceContext} from './SequenceContext.js';
import {
	usePlaying,
	usePlaybackRate,
	useTimelinePosition,
} from './timeline-position-state.js';
import {useBuffering} from './use-buffering.js';
import {useCurrentFrame} from './use-current-frame.js';
import {useIsomorphicLayoutEffect} from './use-isomorphic-layout-effect.js';
import {useMediaBuffering} from './use-media-buffering.js';
import {useRemotionEnvironment} from './use-remotion-environment.js';
import {useRequestVideoCallbackTime} from './use-request-video-callback-time.js';
import {useVideoConfig} from './use-video-config.js';
import {getMediaTime} from './video/get-current-time.js';
import {getPausedMediaSeekTime} from './video/get-paused-media-seek-time.js';
import {warnAboutNonSeekableMedia} from './warn-about-non-seekable-media.js';

// In Safari, amplified media can lag behind by around 0.4 seconds.
const DEFAULT_ACCEPTABLE_TIMESHIFT_WITH_AMPLIFICATION = 0.65;

const getPauseReason = ({
	reason,
	isPremounting,
	isPostmounting,
}: {
	reason: 'not-playing' | 'buffering';
	isPremounting: boolean;
	isPostmounting: boolean;
}) => {
	if (reason === 'buffering') {
		return 'player is buffering but media tag is not';
	}

	if (isPremounting) {
		return 'media is premounting';
	}

	if (isPostmounting) {
		return 'media is postmounting';
	}

	return 'Player is not playing';
};

export const useMediaPlayback = ({
	mediaRef,
	src,
	mediaType,
	playbackRate: localPlaybackRate,
	preservePitch = true,
	onlyWarnForMediaSeekingError,
	acceptableTimeshift,
	pauseWhenBuffering,
	isPremounting,
	isPostmounting,
	onAutoPlayError,
}: {
	mediaRef: RefObject<HTMLVideoElement | HTMLAudioElement | null>;
	src: string | undefined;
	mediaType: 'audio' | 'video';
	playbackRate: number;
	preservePitch: boolean | undefined;
	onlyWarnForMediaSeekingError: boolean;
	acceptableTimeshift: number | null;
	pauseWhenBuffering: boolean;
	isPremounting: boolean;
	isPostmounting: boolean;
	onAutoPlayError: null | (() => void);
}) => {
	const {playbackRate: globalPlaybackRate} = usePlaybackRate();
	const frame = useCurrentFrame();
	const absoluteFrame = useTimelinePosition();
	const playing = usePlaying();
	const playerBuffering = useBuffering();
	const {fps} = useVideoConfig();
	const mediaTrimBefore = useContext(Html5MediaTrimContext);
	const lastSeekDueToShift = useRef<number | null>(null);
	const lastSeek = useRef<number | null>(null);
	const logLevel = useLogLevel();
	const mountTime = useMountTime();

	const isVariableFpsVideoMap = useRef<Record<string, boolean>>({});

	const onVariableFpsVideoDetected = useCallback(() => {
		if (!src) {
			return;
		}

		if (isVariableFpsVideoMap.current[src]) {
			return;
		}

		Log.verbose(
			{logLevel, tag: null},
			`Detected ${src} as a variable FPS video. Disabling buffering while seeking.`,
		);

		isVariableFpsVideoMap.current[src] = true;
	}, [logLevel, src]);

	const rvcCurrentTime = useRequestVideoCallbackTime({
		mediaRef,
		mediaType,
		lastSeek,
		onVariableFpsVideoDetected,
	});

	const mediaTagCurrentTime = useCurrentTimeOfMediaTag(mediaRef);

	const mediaTime = getMediaTime({
		frame,
		playbackRate: localPlaybackRate,
		startFrom: mediaTrimBefore,
		fps,
	});
	// Paused seeks aim at the middle of the frame so Chrome's microsecond
	// truncation of currentTime cannot land before the frame start.
	const desiredUnclampedTime = playing
		? mediaTime
		: getPausedMediaSeekTime({
				desiredTime: mediaTime,
				fps,
			});

	const isMediaTagBuffering = useMediaBuffering({
		element: mediaRef,
		shouldBuffer: pauseWhenBuffering,
		isPremounting,
		isPostmounting,
		logLevel,
		mountTime,
		src: src ?? null,
	});

	const {bufferUntilFirstFrame, isBuffering} = useBufferUntilFirstFrame({
		mediaRef,
		mediaType,
		onVariableFpsVideoDetected,
		pauseWhenBuffering,
		logLevel,
		mountTime,
	});

	const sequenceContext = useContext(SequenceContext);
	const playbackRate =
		localPlaybackRate *
		globalPlaybackRate *
		(sequenceContext?.playbackRate ?? 1);

	const acceptableTimeShiftButLessThanDuration = (() => {
		// For short audio, a lower acceptable time shift is used
		if (mediaRef.current?.duration) {
			return Math.min(
				mediaRef.current.duration,
				acceptableTimeshift ?? DEFAULT_ACCEPTABLE_TIMESHIFT_WITH_AMPLIFICATION,
			);
		}

		return (
			acceptableTimeshift ?? DEFAULT_ACCEPTABLE_TIMESHIFT_WITH_AMPLIFICATION
		);
	})();

	const env = useRemotionEnvironment();

	// This must be a useLayoutEffect, because afterwards, useVolume() looks at the playbackRate
	// and it is also in a useLayoutEffect.
	useIsomorphicLayoutEffect(() => {
		const playbackRateToSet = Math.max(0, playbackRate);
		// Loading a resource resets playbackRate to defaultPlaybackRate.
		if (
			mediaRef.current &&
			mediaRef.current.defaultPlaybackRate !== playbackRateToSet
		) {
			mediaRef.current.defaultPlaybackRate = playbackRateToSet;
		}

		if (
			mediaRef.current &&
			mediaRef.current.playbackRate !== playbackRateToSet
		) {
			mediaRef.current.playbackRate = playbackRateToSet;
		}

		if (mediaRef.current && mediaRef.current.preservesPitch !== preservePitch) {
			mediaRef.current.preservesPitch = preservePitch;
		}
	}, [mediaRef, playbackRate, preservePitch]);

	useIsomorphicLayoutEffect(() => {
		const tagName = mediaType === 'audio' ? '<Html5Audio>' : '<Html5Video>';
		const {current} = mediaRef;
		if (!current) {
			return;
		}

		if (!src) {
			throw new Error(
				`No 'src' attribute was passed to the ${tagName} element.`,
			);
		}

		const isMediaTagBufferingOrStalled = isMediaTagBuffering || isBuffering();
		let pauseReason: 'not-playing' | 'buffering' | null = null;
		if (!playing) {
			pauseReason = 'not-playing';
		} else if (playerBuffering && !isMediaTagBufferingOrStalled) {
			pauseReason = 'buffering';
		}

		if (!current.paused && pauseReason !== null) {
			playbackLogging({
				logLevel,
				tag: 'pause',
				message: `Pausing ${current.src} because ${getPauseReason({
					reason: pauseReason,
					isPremounting,
					isPostmounting,
				})}`,
				mountTime,
			});
			current.pause();
		}

		const action = getMediaSyncAction({
			duration: current.duration,
			currentTime: current.currentTime,
			paused: current.paused,
			ended: current.ended,
			desiredUnclampedTime,
			mediaTagTime: mediaTagCurrentTime.current.time,
			rvcTime: rvcCurrentTime.current?.time ?? null,
			isVariableFpsVideo: Boolean(isVariableFpsVideoMap.current[src]),
			acceptableTimeShift: acceptableTimeShiftButLessThanDuration,
			lastSeekDueToShift: lastSeekDueToShift.current,
			playing,
			playbackRate,
			mediaTagBufferingOrStalled: isMediaTagBufferingOrStalled,
			playerBuffering,
			absoluteFrame,
			onlyWarnForMediaSeekingError,
			isPremounting,
			isPostmounting,
			pauseWhenBuffering,
			mediaType,
		});

		if (action.type === 'none') {
			return;
		}

		if (action.type === 'seek-due-to-shift') {
			lastSeek.current = seek({
				mediaRef: current,
				time: action.shouldBeTime,
				logLevel,
				why: action.why,
				mountTime,
			});
			lastSeekDueToShift.current = lastSeek.current;

			if (action.bufferUntilFirstFrame) {
				bufferUntilFirstFrame(action.shouldBeTime);
			}

			if (action.playReason !== null) {
				playAndHandleNotAllowedError({
					mediaRef,
					mediaType,
					onAutoPlayError,
					logLevel,
					mountTime,
					reason: action.playReason,
					isPlayer: env.isPlayer,
				});
			}

			if (action.warnAboutNonSeekable) {
				warnAboutNonSeekableMedia(current, 'console-error');
			}

			return;
		}

		if (action.type === 'seek-if-not-playing') {
			if (action.why !== null) {
				lastSeek.current = seek({
					mediaRef: current,
					time: action.shouldBeTime,
					logLevel,
					why: action.why,
					mountTime,
				});
			}

			return;
		}

		// action.type === 'play-and-seek'
		if (action.why !== null) {
			lastSeek.current = seek({
				mediaRef: current,
				time: action.shouldBeTime,
				logLevel,
				why: action.why,
				mountTime,
			});
		}

		playAndHandleNotAllowedError({
			mediaRef,
			mediaType,
			onAutoPlayError,
			logLevel,
			mountTime,
			reason: action.playReason,
			isPlayer: env.isPlayer,
		});
		if (action.bufferUntilFirstFrame) {
			bufferUntilFirstFrame(action.shouldBeTime);
		}
	}, [
		absoluteFrame,
		acceptableTimeShiftButLessThanDuration,
		bufferUntilFirstFrame,
		rvcCurrentTime,
		logLevel,
		desiredUnclampedTime,
		isBuffering,
		isMediaTagBuffering,
		mediaRef,
		mediaType,
		onlyWarnForMediaSeekingError,
		playbackRate,
		playerBuffering,
		playing,
		src,
		onAutoPlayError,
		isPremounting,
		isPostmounting,
		pauseWhenBuffering,
		mountTime,
		mediaTagCurrentTime,
		env.isPlayer,
	]);
};
