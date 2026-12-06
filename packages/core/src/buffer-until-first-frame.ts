import {useCallback, useEffect, useMemo, useRef} from 'react';
import type {LogLevel} from './log';
import {playbackLogging} from './playback-logging';
import {useBufferState} from './use-buffer-state';
import {isSafari} from './video/video-fragment';

export const useBufferUntilFirstFrame = ({
	mediaRef,
	mediaType,
	onVariableFpsVideoDetected,
	pauseWhenBuffering,
	playing,
	logLevel,
	mountTime,
}: {
	mediaRef: React.RefObject<HTMLVideoElement | HTMLAudioElement | null>;
	mediaType: 'video' | 'audio';
	onVariableFpsVideoDetected: () => void;
	pauseWhenBuffering: boolean;
	playing: boolean;
	logLevel: LogLevel;
	mountTime: number | null;
}) => {
	const bufferingRef = useRef<boolean>(false);
	const cleanupRef = useRef<(() => void) | null>(null);
	const lastAudioWarmedTimeRef = useRef<number | null>(null);
	const {delayPlayback} = useBufferState();

	useEffect(() => {
		if (!playing) {
			lastAudioWarmedTimeRef.current = null;
		}
	}, [playing]);

	useEffect(() => {
		return () => {
			cleanupRef.current?.();
		};
	}, []);

	const bufferUntilFirstFrame = useCallback(
		(requestedTime: number) => {
			cleanupRef.current?.();

			if (!pauseWhenBuffering) {
				return;
			}

			const {current} = mediaRef;

			if (!current) {
				return;
			}

			if (mediaType === 'audio') {
				const audio = current;
				if (
					audio.muted ||
					audio.volume === 0 ||
					audio.ended ||
					audio.error !== null ||
					(!Number.isNaN(audio.duration) &&
						Number.isFinite(audio.duration) &&
						requestedTime >= audio.duration)
				) {
					return;
				}

				if (
					lastAudioWarmedTimeRef.current !== null &&
					Math.abs(requestedTime - lastAudioWarmedTimeRef.current) < 0.05
				) {
					return;
				}

				bufferingRef.current = true;

				playbackLogging({
					logLevel,
					message: `Buffering ${audio.src} until audio playback advances`,
					mountTime,
					tag: 'buffer',
				});

				const audioPlayback = delayPlayback();
				let audioUnblocked = false;
				let rafId: number | null = null;
				let referenceTime = audio.currentTime;
				let checkAudioClock: () => void = () => {};

				const unblockAudio = () => {
					if (audioUnblocked) {
						return;
					}

					audioUnblocked = true;
					if (rafId !== null && typeof cancelAnimationFrame === 'function') {
						cancelAnimationFrame(rafId);
						rafId = null;
					}

					audio.removeEventListener('ended', unblockAudio);
					audio.removeEventListener('pause', unblockAudio);
					audio.removeEventListener('error', unblockAudio);
					audio.removeEventListener('timeupdate', checkAudioClock);
					bufferingRef.current = false;
					if (cleanupRef.current === unblockAudio) {
						cleanupRef.current = null;
					}

					audioPlayback.unblock();
				};

				// Chrome keeps an <audio> element's currentTime frozen while the audio
				// output device spins up (e.g. ~50ms on speakers, ~200-270ms on Bluetooth),
				// even when readyState is already HAVE_ENOUGH_DATA.
				checkAudioClock = () => {
					if (audioUnblocked) {
						return;
					}

					if (audio.paused || audio.ended || audio.error !== null) {
						unblockAudio();
						return;
					}

					if (audio.seeking) {
						referenceTime = audio.currentTime;
					} else if (audio.currentTime < referenceTime) {
						referenceTime = audio.currentTime;
					} else if (audio.currentTime > referenceTime) {
						lastAudioWarmedTimeRef.current = requestedTime;
						unblockAudio();
						return;
					}

					if (rafId === null && typeof requestAnimationFrame === 'function') {
						rafId = requestAnimationFrame(() => {
							rafId = null;
							checkAudioClock();
						});
					}
				};

				cleanupRef.current = unblockAudio;
				audio.addEventListener('ended', unblockAudio, {once: true});
				audio.addEventListener('pause', unblockAudio, {once: true});
				audio.addEventListener('error', unblockAudio, {once: true});
				audio.addEventListener('timeupdate', checkAudioClock);

				if (typeof requestAnimationFrame === 'function') {
					rafId = requestAnimationFrame(() => {
						rafId = null;
						checkAudioClock();
					});
				}

				return;
			}

			const video = current as HTMLVideoElement;

			if (video.readyState >= video.HAVE_FUTURE_DATA && !isSafari()) {
				playbackLogging({
					logLevel,
					message: `Not using buffer until first frame, because readyState is ${video.readyState} and is not Safari or Desktop Chrome`,
					mountTime,
					tag: 'buffer',
				});
				return;
			}

			if (!video.requestVideoFrameCallback) {
				playbackLogging({
					logLevel,
					message: `Not using buffer until first frame, because requestVideoFrameCallback is not supported`,
					mountTime,
					tag: 'buffer',
				});
				return;
			}

			bufferingRef.current = true;

			playbackLogging({
				logLevel,
				message: `Buffering ${video.src} until the first frame is received`,
				mountTime,
				tag: 'buffer',
			});

			const playback = delayPlayback();
			let unblocked = false;
			let videoFrameCallbackId: number | null = null;

			const unblock = () => {
				if (unblocked) {
					return;
				}

				unblocked = true;
				if (
					videoFrameCallbackId !== null &&
					typeof video.cancelVideoFrameCallback === 'function'
				) {
					video.cancelVideoFrameCallback(videoFrameCallbackId);
					videoFrameCallbackId = null;
				}

				video.removeEventListener('ended', unblock);
				video.removeEventListener('pause', unblock);
				video.removeEventListener('canplay', unblock);
				bufferingRef.current = false;
				if (cleanupRef.current === unblock) {
					cleanupRef.current = null;
				}

				playback.unblock();
			};

			cleanupRef.current = unblock;

			videoFrameCallbackId = video.requestVideoFrameCallback((_, info) => {
				videoFrameCallbackId = null;
				const differenceFromRequested = Math.abs(
					info.mediaTime - requestedTime,
				);
				if (differenceFromRequested > 0.5) {
					onVariableFpsVideoDetected();
				}

				unblock();
			});

			video.addEventListener('ended', unblock, {once: true});
			video.addEventListener('pause', unblock, {once: true});
			video.addEventListener('canplay', unblock, {once: true});
		},
		[
			delayPlayback,
			logLevel,
			mediaRef,
			mediaType,
			mountTime,
			onVariableFpsVideoDetected,
			pauseWhenBuffering,
		],
	);

	return useMemo(() => {
		return {
			isBuffering: () => bufferingRef.current,
			bufferUntilFirstFrame,
		};
	}, [bufferUntilFirstFrame]);
};
