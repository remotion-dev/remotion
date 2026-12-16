import {
	AudioBufferSink,
	InputDisposedError,
	type InputAudioTrack,
} from 'mediabunny';
import {Internals} from 'remotion';
import {
	isAlreadyQueued,
	makeAudioIterator,
	type AudioIterator,
	type QueuedPeriod,
} from './audio/audio-preview-iterator';
import {pitchShiftAudioIterator} from './audio/pitch-shift';
import {rampAudioIterator} from './audio/ramp-audio';
import {
	AUDIO_SCHEDULING_HORIZON_SECONDS,
	processNext,
	StaleWaiterError,
	waitForTurn,
} from './audio/sort-by-priority';
import type {DelayPlaybackIfNotPremounting} from './delay-playback-if-not-premounting';
import {
	makeIteratorWithPriming,
	makeLoopingIterator,
	type AudioBufferSlice,
} from './make-iterator-with-priming';
import type {MediaTiming} from './media-timing';
import type {Nonce} from './nonce-manager';
import type {SharedAudioContextForMediaPlayer} from './shared-audio-context-for-media-player';

export const MINIMUM_AUDIO_BUFFERING_TIME_SECONDS = 0.1;

export const hasEnoughAudioToStartPlayback = (bufferedDuration: number) => {
	return bufferedDuration >= MINIMUM_AUDIO_BUFFERING_TIME_SECONDS;
};

export type AudioIteratorAnchor = {
	// The unlooped time in seconds at which the current iterator was started
	unloopedStartInSeconds: number;
	// The media timestamp emitted by the current iterator at that unlooped time
	mediaStartInSeconds: number;
};

// Looping iterators have continuous timestamps, even after the source wraps.
export const anchorToContinuousTime = ({
	anchor,
	unloopedTimeInSeconds,
	playbackRate,
}: {
	anchor: AudioIteratorAnchor;
	unloopedTimeInSeconds: number;
	playbackRate: number;
}): number => {
	return (
		anchor.mediaStartInSeconds +
		(unloopedTimeInSeconds - anchor.unloopedStartInSeconds) * playbackRate
	);
};

export const audioIteratorManager = ({
	getTiming,
	getCompositionTime,
	audioTrack,
	delayPlaybackHandleIfNotPremounting,
	sharedAudioContext,
	getSequenceEndTimestamp,
	getSequenceDurationInSeconds,
	getMediaEndTimestamp,
	getStartTime,
	getIsPlaying,
	initialMuted,
	initialVolume,
	toneFrequency,
	drawDebugOverlay,
	onError,
}: {
	getTiming: () => MediaTiming | null;
	getCompositionTime: (unloopedTime: number) => number;
	audioTrack: InputAudioTrack;
	delayPlaybackHandleIfNotPremounting: () => DelayPlaybackIfNotPremounting;
	sharedAudioContext: SharedAudioContextForMediaPlayer;
	getSequenceEndTimestamp: () => number;
	getSequenceDurationInSeconds: () => number;
	getMediaEndTimestamp: () => number;
	getStartTime: () => number;
	getIsPlaying: () => boolean;
	initialMuted: boolean;
	initialVolume: number;
	toneFrequency: number;
	drawDebugOverlay: () => void;
	onError: (error: Error) => void;
}) => {
	let muted = initialMuted;
	let currentVolume = Math.max(0, initialVolume);
	let currentToneFrequency = toneFrequency;
	let currentSeek: {
		time: number;
		playbackRate: number;
		trimBefore: number | undefined;
		trimAfter: number | undefined;
		sequenceOffset: number;
		sequenceDurationInFrames: number;
		loop: boolean;
		fps: number;
	} | null = null;

	const gainNode = sharedAudioContext.audioContext.createGain();
	gainNode.gain.value = muted ? 0 : currentVolume;
	gainNode.connect(sharedAudioContext.gainNode);

	const audioSink = new AudioBufferSink(audioTrack);
	const releaseSink = Internals.registerMediabunnySink(audioTrack.input);
	let audioBufferIterator: AudioIterator | null = null;
	// When looping, the iterator emits timestamps that continue monotonically
	// across loop iterations instead of wrapping. This anchor maps the unlooped
	// time to that continuous timeline so the scheduler can align chunks.
	let currentAnchor: AudioIteratorAnchor | null = null;
	let audioIteratorsCreated = 0;
	let totalAudioScheduledInSeconds = 0;
	let isPrebuffering = false;
	let currentDelayHandle: {unblock: () => void} | null = null;

	const unblockCurrentDelayHandle = () => {
		if (currentDelayHandle) {
			currentDelayHandle.unblock();
			currentDelayHandle = null;
		}
	};

	const updatePlaybackHold = () => {
		if (isPrebuffering && !muted && currentVolume > 0) {
			currentDelayHandle ??= delayPlaybackHandleIfNotPremounting();
		} else {
			unblockCurrentDelayHandle();
		}
	};

	const destroyIterator = () => {
		if (audioBufferIterator) {
			audioBufferIterator.destroy();
			audioBufferIterator = null;
			// An outstanding read may never settle. Let sibling clips finish
			// unmounting before the queue picks the next live iterator.
			queueMicrotask(processNext);
		}

		// The anchor and seek describe this decoder's media timeline.
		currentAnchor = null;
		currentSeek = null;
		isPrebuffering = false;
		unblockCurrentDelayHandle();
	};

	const getIteratorTime = (
		newTime: number,
		unloopedTime: number,
		localPlaybackRate: number,
		loop: boolean,
	) => {
		return loop && currentAnchor
			? anchorToContinuousTime({
					anchor: currentAnchor,
					unloopedTimeInSeconds: unloopedTime,
					playbackRate: localPlaybackRate,
				})
			: newTime;
	};

	const pendingScheduleWaiters: {
		remaining: number;
		resolve: () => void;
	}[] = [];

	const notifyChunkScheduled = () => {
		for (let i = pendingScheduleWaiters.length - 1; i >= 0; i--) {
			const waiter = pendingScheduleWaiters[i];
			waiter.remaining--;
			if (waiter.remaining <= 0) {
				waiter.resolve();
				pendingScheduleWaiters.splice(i, 1);
			}
		}
	};

	const waitForNScheduledChunks = (n: number) => {
		if (n <= 0) {
			return Promise.resolve();
		}

		return new Promise<void>((resolve) => {
			pendingScheduleWaiters.push({remaining: n, resolve});
		});
	};

	const onAudioChunk = async ({
		buffer,
		iterator,
	}: {
		buffer: AudioBufferSlice;
		iterator: AudioIterator;
	}) => {
		if (muted) {
			return;
		}

		const startTime = getTiming() ? 0 : getStartTime();
		const sequenceEndTime = getSequenceEndTimestamp();

		const rate = buffer.window?.playbackRate ?? 1;
		const duration = buffer.sourceDurationInSeconds / rate;
		const scheduledStart = Math.max(buffer.timelineTimestamp, startTime);
		const scheduledEnd = Math.min(
			buffer.timelineTimestamp + duration,
			sequenceEndTime,
		);
		if (scheduledEnd <= scheduledStart) return;
		const scheduledDuration = scheduledEnd - scheduledStart;
		totalAudioScheduledInSeconds += scheduledDuration;
		const skip = (scheduledStart - buffer.timelineTimestamp) * rate;
		await iterator.scheduleAudio({
			buffer: buffer.buffer.buffer,
			timestamp: scheduledStart,
			sourceOffsetInSeconds: buffer.sourceOffsetInSeconds + skip,
			sourceDurationInSeconds: scheduledDuration * rate,
			window: buffer.window,
		});

		drawDebugOverlay();
	};

	const startAudioIterator = ({
		playbackRate,
		localPlaybackRate,
		startFromSecond,
		unloopedStartFromSecond,
		loop,
	}: {
		startFromSecond: number;
		unloopedStartFromSecond: number;
		playbackRate: number;
		localPlaybackRate: number;
		loop: boolean;
	}) => {
		// Audio iterators only schedule forward during Studio playback.
		if (muted || playbackRate <= 0) {
			return;
		}

		const timing = getTiming();
		const sourceStart = timing
			? getStartTime() +
				timing.positionAt(
					unloopedStartFromSecond * timing.fps,
					getMediaEndTimestamp(),
				).sourceFrame /
					timing.fps
			: startFromSecond;
		const maximumTimestamp =
			timing || loop || currentToneFrequency !== 1
				? getMediaEndTimestamp()
				: Math.min(getMediaEndTimestamp(), getSequenceEndTimestamp());
		if (sourceStart >= maximumTimestamp) {
			return;
		}

		audioBufferIterator?.destroy();
		unblockCurrentDelayHandle();

		currentAnchor = {
			unloopedStartInSeconds: unloopedStartFromSecond,
			mediaStartInSeconds: startFromSecond,
		};

		const maximumContinuousTimestamp = timing
			? Infinity
			: anchorToContinuousTime({
					anchor: currentAnchor,
					unloopedTimeInSeconds: getSequenceDurationInSeconds(),
					playbackRate: localPlaybackRate,
				});
		const controller = new AbortController();
		const openSource = (start: number) =>
			loop
				? makeLoopingIterator({
						signal: controller.signal,
						audioSink,
						seekTimeInSeconds: start,
						loopStartInSeconds: getStartTime(),
						segmentEndInSeconds: maximumTimestamp,
						maximumContinuousTimestamp,
					})
				: makeIteratorWithPriming({
						signal: controller.signal,
						audioSink,
						timeToSeek: start,
						maximumTimestamp,
					});
		const source = timing
			? rampAudioIterator({
					openSource,
					trimStart: getStartTime(),
					signal: controller.signal,
					start: unloopedStartFromSecond,
					sourceStart,
					mediaDuration: getMediaEndTimestamp(),
					getTiming,
					globalPitch: currentToneFrequency,
				})
			: pitchShiftAudioIterator({
					iterator: openSource(sourceStart),
					toneFrequency: currentToneFrequency,
				});
		const getStartTimeInAudioContext = () =>
			sharedAudioContext.audioSyncAnchor.value +
			getCompositionTime(unloopedStartFromSecond);
		const iterator = makeAudioIterator({
			getStartTimeInAudioContext,
			controller,
			startFromSecond,
			iterator: source,
			gainNode,
			playbackRate,
			subscribeToAudioPlayback: sharedAudioContext.subscribeToAudioPlayback,
			onError,
		});
		audioIteratorsCreated++;
		audioBufferIterator = iterator;
		isPrebuffering = true;
		updatePlaybackHold();

		const finishPrebuffering = () => {
			if (audioBufferIterator !== iterator || !isPrebuffering) return;
			isPrebuffering = false;
			unblockCurrentDelayHandle();
		};

		const scheduleNext = () => {
			waitForTurn({
				getPriority: () => {
					if (iterator.isDestroyed()) return null;

					if (getIsPlaying()) {
						return (
							getStartTimeInAudioContext() +
							(iterator.guessNextTimestamp() - startFromSecond) / playbackRate -
							sharedAudioContext.audioContext.currentTime
						);
					}

					// Prebuffer future and slow clips even with a stationary clock.
					const prepared = iterator.getBufferedDuration();
					if (!hasEnoughAudioToStartPlayback(prepared)) return 0;
					const ahead = prepared / playbackRate;
					return ahead > AUDIO_SCHEDULING_HORIZON_SECONDS ? Infinity : ahead;
				},
				fn: async () => {
					const result = await iterator.getNextFn();
					if (result.value && !iterator.isDestroyed()) {
						await onAudioChunk({buffer: result.value, iterator});
					}

					// Posting transfers ownership, but delivery is asynchronous.
					// Confirm the initial queue before unblocking the Player.
					if (
						isPrebuffering &&
						(result.done ||
							hasEnoughAudioToStartPlayback(iterator.getBufferedDuration()))
					) {
						await iterator.waitForQueuedAudio();
					}

					return result.done;
				},
				onDone: (done, next) => {
					if (iterator.isDestroyed() || done) {
						finishPrebuffering();
						next();
						return;
					}

					// Count timeline coverage, including silence. A single PCM
					// packet can span the whole horizon (issue #9394).
					if (hasEnoughAudioToStartPlayback(iterator.getBufferedDuration())) {
						finishPrebuffering();
					}

					notifyChunkScheduled();
					scheduleNext();
				},
				onError: (error) => {
					// Only a replaced iterator invalidates a pending read. A seek
					// can change the nonce while retaining the same decoder.
					if (
						iterator.isDestroyed() ||
						error instanceof InputDisposedError ||
						error instanceof StaleWaiterError
					) {
						finishPrebuffering();
						return;
					}

					iterator.destroy();
					finishPrebuffering();
					onError(error as Error);
				},
			});
		};

		scheduleNext();
	};

	const seek = ({
		newTime,
		unloopedNewTime,
		nonce,
		playbackRate,
		localPlaybackRate,
		loop,
		trimBefore,
		trimAfter,
		sequenceOffset,
		sequenceDurationInFrames,
		fps,
	}: {
		newTime: number;
		unloopedNewTime: number;
		nonce: Nonce;
		playbackRate: number;
		localPlaybackRate: number;
		loop: boolean;
		trimBefore: number | undefined;
		trimAfter: number | undefined;
		sequenceOffset: number;
		sequenceDurationInFrames: number;
		fps: number;
	}) => {
		if (nonce.isStale()) {
			return;
		}

		if (
			currentSeek !== null &&
			currentSeek.time === newTime &&
			currentSeek.playbackRate === playbackRate &&
			currentSeek.trimBefore === trimBefore &&
			currentSeek.trimAfter === trimAfter &&
			currentSeek.sequenceOffset === sequenceOffset &&
			currentSeek.sequenceDurationInFrames === sequenceDurationInFrames &&
			currentSeek.loop === loop &&
			currentSeek.fps === fps &&
			(muted || (audioBufferIterator && !audioBufferIterator.isDestroyed()))
		) {
			return;
		}

		currentSeek = {
			time: newTime,
			playbackRate,
			trimBefore,
			trimAfter,
			sequenceOffset,
			sequenceDurationInFrames,
			loop,
			fps,
		};

		if (muted) {
			return;
		}

		if (audioBufferIterator && !audioBufferIterator.isDestroyed()) {
			// When looping, queued chunks carry continuous timestamps that don't
			// wrap at loop boundaries. Map the new time into that continuous
			// frame so it can be compared against the queued period.
			const timeToCheck = getIteratorTime(
				newTime,
				unloopedNewTime,
				localPlaybackRate,
				loop,
			);
			const queuedPeriod = audioBufferIterator.getQueuedPeriod();
			// Queued timestamps are in media seconds, so convert the Player's
			// AudioContext tolerance using the combined media and Player rate.
			const anchorTolerance =
				Internals.getAudioSyncAnchorTolerance(sharedAudioContext.audioContext) *
				Math.abs(playbackRate);
			// If there is a missing period, but we'd have no chance to schedule audio,
			// then let's not bother. Let's just leave the gap.
			const queuedPeriodMinusLatency: QueuedPeriod | null = queuedPeriod
				? {
						from: queuedPeriod.from - anchorTolerance,
						until: queuedPeriod.until,
					}
				: null;
			const currentTimeIsAlreadyQueued = isAlreadyQueued(
				timeToCheck,
				queuedPeriodMinusLatency,
			);
			if (currentTimeIsAlreadyQueued) {
				processNext();
				// current time is scheduled, will keep scheduling
				return;
			}

			const currentIteratorTimestamp = audioBufferIterator.guessNextTimestamp();
			const iteratorHasAdvancedThroughSilence =
				currentAnchor !== null &&
				unloopedNewTime >= currentAnchor.unloopedStartInSeconds &&
				currentIteratorTimestamp >= timeToCheck;
			if (
				iteratorHasAdvancedThroughSilence ||
				(currentIteratorTimestamp < timeToCheck &&
					Math.abs(currentIteratorTimestamp - timeToCheck) < 1)
			) {
				processNext();
				// The iterator has either advanced beyond the current time, meaning
				// the gap is known silence, or is less than 1 second behind. Let it run.
				return;
			}
		}

		startAudioIterator({
			playbackRate,
			localPlaybackRate,
			startFromSecond: newTime,
			unloopedStartFromSecond: unloopedNewTime,
			loop,
		});

		// Not further scheduling, initial iterator is already running
	};

	return {
		startAudioIterator,
		rescheduleAudio: (
			newTime: number | null,
			unloopedTime: number,
			localPlaybackRate: number,
			loop: boolean,
		) => {
			if (
				newTime !== null &&
				audioBufferIterator?.rescheduleAudio(
					getIteratorTime(newTime, unloopedTime, localPlaybackRate, loop),
				)
			) {
				if (
					!audioBufferIterator.isFinished() &&
					!hasEnoughAudioToStartPlayback(
						audioBufferIterator.getBufferedDuration(),
					)
				) {
					isPrebuffering = true;
					updatePlaybackHold();
				}

				processNext();
				return true;
			}

			// Missing live samples require a fresh decoder when the caller seeks.
			destroyIterator();
			return false;
		},
		getAudioBufferIterator: () => audioBufferIterator,
		getCurrentAnchor: () => currentAnchor,
		destroyIterator,
		dispose: () => {
			destroyIterator();
			gainNode.disconnect();
			releaseSink();
		},
		seek,
		getAudioIteratorsCreated: () => audioIteratorsCreated,
		getTotalAudioScheduledInSeconds: () => totalAudioScheduledInSeconds,
		setAudioState: (newMuted: boolean, volume: number) => {
			const muteChanged = muted !== newMuted;
			muted = newMuted;
			currentVolume = Math.max(0, volume);
			gainNode.gain.value = muted ? 0 : currentVolume;
			if (muteChanged && muted) {
				destroyIterator();
			} else if (muteChanged) {
				// An unmute at the same frame still needs a fresh iterator.
				currentSeek = null;
			}

			updatePlaybackHold();
		},
		setToneFrequency: (newToneFrequency: number) => {
			currentToneFrequency = newToneFrequency;
		},
		waitForNScheduledChunks,
	};
};

export type AudioIteratorManager = ReturnType<typeof audioIteratorManager>;
