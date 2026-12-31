import type {Input} from 'mediabunny';
import type {
	EffectChainState,
	EffectDefinitionAndStack,
	LogLevel,
	ScheduleAudioNodeResult,
	useBufferState,
} from 'remotion';
import {Internals} from 'remotion';
import {
	anchorToContinuousTime,
	audioIteratorManager,
	type AudioIteratorManager,
} from './audio-iterator-manager';
import {
	getDurationOfNode,
	getScheduledTime,
	getTrimStartForAudioNode,
} from './audio/get-scheduled-time';
import {processNext} from './audio/sort-by-priority';
import {drawPreviewOverlay} from './debug-overlay/preview-overlay';
import {acquireSharedInput} from './get-shared-input';
import {calculateEndTime, getTimeInSeconds} from './get-time-in-seconds';
import {resolveAudioTrack} from './helpers/resolve-audio-track';
import {isNetworkError} from './is-type-of-error';
import type {MediaTiming} from './media-timing';
import type {Nonce, NonceManager} from './nonce-manager';
import {makeNonceManager} from './nonce-manager';
import {PremountAwareDelayPlayback} from './premount-aware-delay-playback';
import type {MediaRequestInit} from './request-init';
import type {SharedAudioContextForMediaPlayer} from './shared-audio-context-for-media-player';
import type {VideoIteratorManager} from './video-iterator-manager';
import {
	isSequentialMediaTimeAdvance,
	videoIteratorManager,
} from './video-iterator-manager';
import type {
	MaxCanvasSinkFrameSize,
	OnVideoFrame,
	VideoFrameMetadata,
} from './video/props';

export type MediaPlayerInitResult =
	| {type: 'success'; durationInSeconds: number}
	| {type: 'unknown-container-format'; error: Error}
	| {type: 'cannot-decode'; error: Error}
	| {type: 'cannot-decode-prores'}
	| {type: 'network-error'; error: Error}
	| {type: 'no-tracks'}
	| {type: 'disposed'};

export type MediaSeekIntent =
	| {readonly revision: number; readonly playing: boolean}
	// An internal resync after media configuration changes, not a timeline seek.
	| 'discontinuity'
	| null;

type StartupTiming = {
	readonly ramp: MediaTiming | null;
	readonly sequenceOffset: number;
	readonly sequenceDurationInFrames: number;
	readonly trimBefore: number | undefined;
	readonly trimAfter: number | undefined;
	readonly toneFrequency: number;
	readonly playbackRate: number;
	readonly globalPlaybackRate: number;
	readonly fps: number;
	readonly loop: boolean;
};

export class MediaPlayer {
	private tagType: 'audio' | 'video';
	private canvas: HTMLCanvasElement | OffscreenCanvas | null;
	private context:
		| OffscreenCanvasRenderingContext2D
		| CanvasRenderingContext2D
		| null;

	private src: string;
	private logLevel: LogLevel;
	private ramp: MediaTiming | null;
	private playbackRate: number;
	private toneFrequency: number;
	private globalPlaybackRate: number;
	private audioStreamIndex: number | null;

	private sharedAudioContext: SharedAudioContextForMediaPlayer | null;

	audioIteratorManager: AudioIteratorManager | null = null;
	private muted = false;
	private volume = 1;
	private audioInitialized = false;
	private deferredAudioError: Error | null = null;
	videoIteratorManager: VideoIteratorManager | null = null;

	private playing = false;
	private isPremounting: boolean;
	private isPostmounting: boolean;
	private lastRequestedTime = 0;
	private initialVideoTarget:
		| (StartupTiming & {
				readonly time: number;
				readonly revision: number | null;
				readonly playing: boolean;
		  })
		| null = null;

	private lastTimelineSeek: Exclude<MediaSeekIntent, 'discontinuity'> = null;
	private satisfiedSeekRevision = 0;
	private seekRevision = 0;
	private loop = false;
	private fps: number;

	private trimBefore: number | undefined;
	private trimAfter: number | undefined;
	private sequenceDurationInFrames: number;
	private sequenceOffset: number;

	private totalDuration: number | undefined;

	private debugOverlay = false;

	private nonceManager: NonceManager;

	private onVideoFrameCallback: OnVideoFrame | null = null;
	private getLocalFrame: (() => number) | null;

	private onCanvasUpdated: ((canvas: HTMLCanvasElement) => void) | null = null;

	private getEffects: () => EffectDefinitionAndStack<unknown>[];
	private getEffectChainState: (
		width: number,
		height: number,
	) => EffectChainState | null;

	private maxCanvasSinkFrameSize: MaxCanvasSinkFrameSize | null;
	private pauseWhenBuffering: boolean;
	private catchUpOnStart: boolean;

	private initializationPromise: Promise<MediaPlayerInitResult> | null = null;

	private premountAwareDelayPlayback: PremountAwareDelayPlayback;
	private seekPromiseChain: Promise<unknown> = Promise.resolve();
	private terminalError: Error | null = null;
	private onError: ((error: Error) => void) | null;

	constructor({
		ramp,
		canvas,
		src,
		logLevel,
		sharedAudioContext,
		loop,
		trimBefore,
		trimAfter,
		playbackRate,
		toneFrequency,
		globalPlaybackRate,
		audioStreamIndex,
		fps,
		debugOverlay,
		bufferState,
		isPremounting,
		isPostmounting,
		durationInFrames,
		onVideoFrameCallback,
		getLocalFrame,
		playing,
		sequenceOffset,
		credentials,
		requestInit,
		tagType,
		getEffects,
		getEffectChainState,
		maxCanvasSinkFrameSize,
		pauseWhenBuffering,
		catchUpOnStart,
		onError,
	}: {
		canvas: HTMLCanvasElement | OffscreenCanvas | null;
		src: string;
		logLevel: LogLevel;
		sharedAudioContext: SharedAudioContextForMediaPlayer | null;
		loop: boolean;
		trimBefore: number | undefined;
		trimAfter: number | undefined;
		ramp: MediaTiming | null;
		playbackRate: number;
		toneFrequency: number;
		globalPlaybackRate: number;
		audioStreamIndex: number | null;
		fps: number;
		debugOverlay: boolean;
		bufferState: ReturnType<typeof useBufferState>;
		isPremounting: boolean;
		isPostmounting: boolean;
		durationInFrames: number;
		onVideoFrameCallback: OnVideoFrame | null;
		getLocalFrame: (() => number) | null;
		playing: boolean;
		sequenceOffset: number;
		credentials: RequestCredentials | undefined;
		requestInit: MediaRequestInit | undefined;
		tagType: 'audio' | 'video';
		getEffects: () => EffectDefinitionAndStack<unknown>[];
		getEffectChainState: (
			width: number,
			height: number,
		) => EffectChainState | null;
		maxCanvasSinkFrameSize: MaxCanvasSinkFrameSize | null;
		pauseWhenBuffering: boolean;
		catchUpOnStart: boolean | null;
		onError: ((error: Error) => void) | null;
	}) {
		this.canvas = canvas ?? null;
		this.src = src;
		this.logLevel = logLevel;
		this.sharedAudioContext = sharedAudioContext;
		this.ramp = ramp;
		this.playbackRate = playbackRate;
		this.toneFrequency = toneFrequency;
		this.globalPlaybackRate = globalPlaybackRate;
		this.loop = loop;
		this.trimBefore = trimBefore;
		this.trimAfter = trimAfter;
		this.audioStreamIndex = audioStreamIndex;
		this.fps = fps;
		this.debugOverlay = debugOverlay;
		this.pauseWhenBuffering = pauseWhenBuffering;
		this.catchUpOnStart = catchUpOnStart ?? false;
		this.premountAwareDelayPlayback = new PremountAwareDelayPlayback({
			bufferState,
			isPremounting,
			isPostmounting,
			pauseWhenBuffering,
		});
		this.sequenceDurationInFrames = durationInFrames;
		this.nonceManager = makeNonceManager();
		this.onVideoFrameCallback = onVideoFrameCallback;
		this.getLocalFrame = getLocalFrame;
		this.playing = playing;
		this.isPremounting = isPremounting;
		this.isPostmounting = isPostmounting;
		this.sequenceOffset = sequenceOffset;
		// Reuse a shared, reference-counted Input per (src, credentials,
		// requestInit) so mounting a new range does not re-parse the container or
		// cold-seek — the byte cache and demuxer state stay warm across ranges.
		const {input, getDuration, release} = acquireSharedInput({
			src: this.src,
			credentials,
			requestInit,
			logLevel,
		});
		this.input = input;
		this.getDuration = getDuration;
		this.releaseInput = release;
		this.tagType = tagType;
		this.getEffects = getEffects;
		this.getEffectChainState = getEffectChainState;
		this.maxCanvasSinkFrameSize = maxCanvasSinkFrameSize;
		this.onError = onError;

		if (canvas) {
			const context = canvas.getContext('2d', {
				alpha: true,
			}) as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;

			if (!context) {
				throw new Error('Could not get 2D context from canvas');
			}

			this.context = context;
		} else {
			this.context = null;
		}
	}

	private input: Input;
	private getDuration: () => Promise<number>;
	private releaseInput: () => void;
	// Per-player disposal flag. The Input is now shared and reference counted, so
	// `this.input.disposed` no longer tells us whether THIS player was disposed
	// (the Input stays alive while other players hold it). This flag tracks our
	// own lifecycle instead.
	private disposed = false;

	private isDisposalError(): boolean {
		return this.disposed || this.input.disposed === true;
	}

	private reportTerminalError(error: Error): void {
		if (this.terminalError || this.isDisposalError()) {
			return;
		}

		this.terminalError = error;
		this.playing = false;
		this.audioIteratorManager?.destroyIterator();
		this.videoIteratorManager?.destroy();
		this.onError?.(error);
	}

	public initialize(
		startTimeUnresolved: number,
		initialMuted: boolean,
		initialVolume: number,
		initialTimelineRevision: number | null,
	): Promise<MediaPlayerInitResult> {
		this.muted = initialMuted;
		this.volume = initialVolume;
		this.lastRequestedTime = startTimeUnresolved;
		this.lastTimelineSeek =
			initialTimelineRevision === null
				? null
				: {revision: initialTimelineRevision, playing: this.playing};
		const promise = this._initialize(this.seekRevision);
		this.initializationPromise = promise;
		this.seekPromiseChain = promise;
		return promise;
	}

	private getStartTime(): number {
		return (this.trimBefore ?? 0) / this.fps;
	}

	private getSequenceEndTimestamp(): number {
		// Cap at the media time corresponding to the end of the sequence
		return (
			(this.sequenceDurationInFrames / this.fps) * this.playbackRate +
			(this.ramp ? 0 : this.getStartTime())
		);
	}

	private getSequenceDurationInSeconds(): number {
		return this.sequenceDurationInFrames / this.fps;
	}

	private getMediaEndTimestamp(): number {
		return calculateEndTime({
			mediaDurationInSeconds: this.totalDuration!,
			ifNoMediaDuration: 'fail',
			src: this.src,
			trimAfter: this.trimAfter,
			trimBefore: this.trimBefore,
			fps: this.fps,
		});
	}

	private getLoopSegmentMediaEndTimestamp(): number {
		if (this.ramp) return this.getMediaEndTimestamp();
		return Math.min(
			this.getMediaEndTimestamp(),
			this.getSequenceEndTimestamp(),
		);
	}

	private async initializeAudio(): Promise<Extract<
		MediaPlayerInitResult,
		{type: 'cannot-decode' | 'no-tracks' | 'disposed'}
	> | null> {
		if (this.audioInitialized || this.muted || !this.sharedAudioContext) {
			return null;
		}

		using _ =
			this.volume > 0 ? this.delayPlaybackHandleIfNotPremounting() : null;
		const [videoTrack, audioTracks] = await Promise.all([
			this.input.getPrimaryVideoTrack(),
			this.input.getAudioTracks(),
		]);
		if (this.isDisposalError()) {
			return {type: 'disposed'};
		}

		if (this.muted) {
			return null;
		}

		const audioTrack = await resolveAudioTrack({
			videoTrack,
			audioTracks,
			audioStreamIndex: this.audioStreamIndex,
		});
		if (this.isDisposalError()) {
			return {type: 'disposed'};
		}

		if (this.muted) {
			return null;
		}

		if (!videoTrack && !audioTrack) {
			return {type: 'no-tracks'};
		}

		if (!audioTrack) {
			this.audioInitialized = true;
			return null;
		}

		if (await audioTrack.isLive()) {
			throw new Error(
				'Live streams are not currently supported by Remotion. Sorry! Source: ' +
					this.src,
			);
		}

		if (await audioTrack.isRelativeToUnixEpoch()) {
			throw new Error(
				'Streams with UNIX timestamps are not currently supported by Remotion. Sorry! Source: ' +
					this.src,
			);
		}

		const canDecode = await audioTrack.canDecode();
		if (this.isDisposalError()) {
			return {type: 'disposed'};
		}

		if (this.muted) {
			return null;
		}

		if (!canDecode) {
			const error = new Error(
				`Cannot decode audio track ${audioTrack.id} (${audioTrack.codec ?? 'unknown codec'}) in ${this.src}.`,
			);
			if (this.volume <= 0) {
				this.audioInitialized = true;
				this.deferredAudioError = error;
				return null;
			}

			return {type: 'cannot-decode', error};
		}

		this.audioIteratorManager = audioIteratorManager({
			getTiming: () => this.ramp,
			audioTrack,
			delayPlaybackHandleIfNotPremounting:
				this.delayPlaybackHandleIfNotPremounting,
			sharedAudioContext: this.sharedAudioContext,
			getMediaEndTimestamp: () => this.getMediaEndTimestamp(),
			getSequenceEndTimestamp: () => this.getSequenceEndTimestamp(),
			getStartTime: () => this.getStartTime(),
			getIsPlaying: () => this.playing,
			initialMuted: this.muted,
			initialVolume: this.volume,
			toneFrequency: this.toneFrequency,
			drawDebugOverlay: this.drawDebugOverlay,
			onError: (error) => {
				if (!this.muted && this.volume > 0) {
					this.reportTerminalError(error);
					return;
				}

				this.audioIteratorManager?.dispose();
				this.audioIteratorManager = null;
				this.deferredAudioError = error;
			},
			getSequenceDurationInSeconds: () => this.getSequenceDurationInSeconds(),
		});
		this.audioInitialized = true;
		return null;
	}

	public updateInitialVideoTime(
		time: number,
		revision: number | null,
		playing: boolean,
		timing: StartupTiming,
	): void {
		if (this.tagType !== 'video') return;
		const previous = this.initialVideoTarget;
		const current = previous ?? {
			ramp: this.ramp,
			sequenceOffset: this.sequenceOffset,
			sequenceDurationInFrames: this.sequenceDurationInFrames,
			fps: this.fps,
			globalPlaybackRate: this.globalPlaybackRate,
			trimBefore: this.trimBefore,
			trimAfter: this.trimAfter,
			toneFrequency: this.toneFrequency,
			playbackRate: this.playbackRate,
			loop: this.loop,
		};
		const sameTiming =
			current.ramp === timing.ramp &&
			current.sequenceOffset === timing.sequenceOffset &&
			current.sequenceDurationInFrames === timing.sequenceDurationInFrames &&
			current.globalPlaybackRate === timing.globalPlaybackRate &&
			current.fps === timing.fps &&
			current.trimBefore === timing.trimBefore &&
			current.trimAfter === timing.trimAfter &&
			current.playbackRate === timing.playbackRate &&
			current.toneFrequency === timing.toneFrequency &&
			current.loop === timing.loop;
		const lastRevision = previous
			? previous.revision
			: (this.lastTimelineSeek?.revision ?? null);
		// Playback ticks must not cancel the first frame, even after a startup seek.
		if (playing && revision === lastRevision && sameTiming) return;

		// Keep requests separate from the seek actually applied to the iterator.
		// A seek during an async effect must still be a discontinuity at readiness.
		this.initialVideoTarget = {time, revision, playing, ...timing};
		if (!sameTiming || time !== (previous?.time ?? this.lastRequestedTime)) {
			this.videoIteratorManager?.cancelPendingFrameWait(false);
		}
	}

	private async _initialize(
		seekRevision: number,
	): Promise<MediaPlayerInitResult> {
		const localFrame = this.getLocalFrame?.() ?? startTimeUnresolved * this.fps;
		using _ = this.delayPlaybackHandleIfNotPremounting();
		try {
			if (this.isDisposalError()) {
				return {type: 'disposed'};
			}

			try {
				await this.input.getFormat();
			} catch (error) {
				if (this.isDisposalError()) {
					return {type: 'disposed'};
				}

				const err = error as Error;

				if (isNetworkError(err)) {
					throw error;
				}

				Internals.Log.error(
					{logLevel: this.logLevel, tag: '@remotion/media'},
					`[MediaPlayer] Failed to recognize format for ${this.src}`,
					error,
				);

				return {type: 'unknown-container-format', error: err};
			}

			const [durationInSeconds, videoTrack] = await Promise.all([
				this.getDuration(),
				this.input.getPrimaryVideoTrack(),
			]);
			if (this.isDisposalError()) {
				return {type: 'disposed'};
			}

			this.totalDuration = durationInSeconds;

			if (videoTrack && this.tagType === 'video') {
				if (await videoTrack.isLive()) {
					throw new Error(
						'Live streams are not currently supported by Remotion. Sorry! Source: ' +
							this.src,
					);
				}

				if (await videoTrack.isRelativeToUnixEpoch()) {
					throw new Error(
						'Streams with UNIX timestamps are not currently supported by Remotion. Sorry! Source: ' +
							this.src,
					);
				}

				const canDecode = await videoTrack.canDecode();

				if (!canDecode) {
					if (videoTrack.codec === 'prores') {
						return {type: 'cannot-decode-prores'};
					}

					return {
						type: 'cannot-decode',
						error: new Error(
							`Cannot decode video track ${videoTrack.id} (${videoTrack.codec ?? 'unknown codec'}) in ${this.src}.`,
						),
					};
				}

				if (this.isDisposalError()) {
					return {type: 'disposed'};
				}

				this.videoIteratorManager = await videoIteratorManager({
					getIsDisposed: () => this.isDisposalError(),
					videoTrack,
					delayPlaybackHandleIfNotPremounting:
						this.delayPlaybackHandleIfNotPremounting,
					context: this.context,
					canvas: this.canvas,
					getOnVideoFrameCallback: () => this.onVideoFrameCallback,
					logLevel: this.logLevel,
					drawDebugOverlay: this.drawDebugOverlay,
					getLoopSegmentMediaEndTimestamp: () =>
						this.getLoopSegmentMediaEndTimestamp(),
					getStartTime: () => this.getStartTime(),
					getIsLooping: () => this.loop,
					getEffects: this.getEffects,
					getEffectChainState: this.getEffectChainState,
					maxCanvasSinkFrameSize: this.maxCanvasSinkFrameSize,
					// Catching up moves forward; reverse playback keeps the normal path.
					getCatchesUp: () =>
						!this.pauseWhenBuffering &&
						this.playbackRate * this.globalPlaybackRate > 0,
					getIsPlaying: () => this.playing,
				});
				this.videoIteratorManager.setCanvasUpdateCallback(this.onCanvasUpdated);
			}

			if (this.isDisposalError()) {
				return {type: 'disposed'};
			}

			const audioResult = await this.initializeAudio();
			if (audioResult) {
				return audioResult;
			}

			// Resolve a startup seek with the timing props from the same render.
			const target = this.initialVideoTarget;
			if (target) {
				// Audio setup may have completed with the original pitch compensation.
				// Update it before the first iterator starts at the new rate.
				this.toneFrequency = target.toneFrequency;
				this.audioIteratorManager?.setToneFrequency(target.toneFrequency);
				this.ramp = target.ramp;
				this.playbackRate = target.playbackRate;
				this.globalPlaybackRate = target.globalPlaybackRate;
				this.fps = target.fps;
				this.sequenceOffset = target.sequenceOffset;
				this.sequenceDurationInFrames = target.sequenceDurationInFrames;
				this.loop = target.loop;
				this.trimBefore = target.trimBefore;
				this.trimAfter = target.trimAfter;
				this.lastRequestedTime = target.time;
				this.lastTimelineSeek =
					target.revision === null
						? null
						: {revision: target.revision, playing: target.playing};
			}

			const startTimeUnresolved = this.lastRequestedTime;
			const startTime = this.getTrimmedTime(startTimeUnresolved);

			if (startTime === null) {
				throw new Error(`should have asserted that the time is not null`);
			}

			const nonce = this.nonceManager.createAsyncOperation();

			try {
				await Promise.all([
					this.audioIteratorManager
						? this.audioIteratorManager.startAudioIterator({
								nonce,
								playbackRate: this.playbackRate * this.globalPlaybackRate,
								startFromSecond: this.ramp ? startTimeUnresolved : startTime,
								unloopedStartFromSecond: startTimeUnresolved,
								scheduleAudioNode: this.scheduleAudioNode,
								getTargetTime: this.getTargetTime,
								logLevel: this.logLevel,
								loop: this.loop,
								unscheduleAudioNode:
									this.sharedAudioContext!.unscheduleAudioNode,
								getAudioContextCurrentTimeMockedInTest: () =>
									this.sharedAudioContext!.audioContext.currentTime,
							})
						: Promise.resolve(),
					this.videoIteratorManager?.startVideoIterator({
						time: startTime,
						localFrame,
						nonce,
						seekRevision,
						catchUp:
							(this.playing || this.catchUpOnStart) &&
							!this.pauseWhenBuffering &&
							this.playbackRate * this.globalPlaybackRate > 0,
					}),
				]);
			} catch (error) {
				if (this.isDisposalError()) {
					return {type: 'disposed'};
				}

				Internals.Log.error(
					{logLevel: this.logLevel, tag: '@remotion/media'},
					'[MediaPlayer] Failed to start audio and video iterators',
					error,
				);
			}

			if (this.isDisposalError()) {
				return {type: 'disposed'};
			}

			return {type: 'success', durationInSeconds};
		} catch (error) {
			if (this.isDisposalError()) {
				return {type: 'disposed'};
			}

			const err = error as Error;

			if (isNetworkError(err)) {
				Internals.Log.error(
					{logLevel: this.logLevel, tag: '@remotion/media'},
					`[MediaPlayer] Network/CORS error for ${this.src}`,
					err,
				);
				return {type: 'network-error', error: err};
			}

			Internals.Log.error(
				{logLevel: this.logLevel, tag: '@remotion/media'},
				'[MediaPlayer] Failed to initialize',
				error,
			);
			throw error;
		}
	}

	private seekToWithQueue = async (
		newTime: number,
		unloopedNewTime: number,
		continuesPlayback: boolean,
	) => {
		const localFrame = this.getLocalFrame?.() ?? unloopedNewTime * this.fps;
		const nonce = this.nonceManager.createAsyncOperation();
		this.videoIteratorManager?.cancelStaleEffect(false);
		const seek = this.seekPromiseChain.then(() =>
			this.seekToDoNotCallDirectly(
				newTime,
				unloopedNewTime,
				localFrame,
				nonce,
				continuesPlayback,
			),
		);
		this.seekPromiseChain = seek;
		await seek;
	};

	public async seekTo(time: number, intent: MediaSeekIntent): Promise<void> {
		if (this.terminalError || this.isDisposalError()) {
			return;
		}

		const newTime = this.getTrimmedTime(time);

		if (newTime === null) {
			throw new Error(`should have asserted that the time is not null`);
		}

		const continuesPlayback =
			intent === null
				? isSequentialMediaTimeAdvance({
						previousTime: this.lastRequestedTime,
						newTime: time,
						isPlaying: this.playing,
						// These times are timeline seconds, before the clip playback rate is applied.
						playbackRate: Math.max(
							1,
							Math.ceil(Math.abs(this.globalPlaybackRate)),
						),
						fps: this.fps,
					})
				: intent !== 'discontinuity' &&
					intent.playing &&
					intent.revision === this.lastTimelineSeek?.revision &&
					time >= this.lastRequestedTime;
		if (
			!continuesPlayback &&
			!this.videoIteratorManager?.retainPendingFrame(newTime)
		) {
			this.videoIteratorManager?.cancelPendingFrameWait(
				intent !== 'discontinuity' &&
					(!this.playing || this.globalPlaybackRate < 0),
			);
		}

		this.lastRequestedTime = time;
		if (intent === 'discontinuity') {
			this.seekRevision++;
		} else {
			if (
				intent === null
					? !continuesPlayback
					: intent.revision !== this.lastTimelineSeek?.revision
			) {
				this.seekRevision++;
			}

			this.lastTimelineSeek = intent;
		}

		await this.seekToWithQueue(newTime, time, continuesPlayback);
	}

	private async seekToDoNotCallDirectly(
		newTime: number,
		unloopedNewTime: number,
		localFrame: number,
		nonce: Nonce,
		continuesPlayback: boolean,
	): Promise<void> {
		if (nonce.isStale() || this.terminalError || this.isDisposalError()) {
			return;
		}

		try {
			const audioResult = await this.initializeAudio();
			if (audioResult) {
				if (audioResult.type !== 'disposed') {
					this.reportTerminalError(
						audioResult.type === 'cannot-decode'
							? audioResult.error
							: new Error(`No video or audio tracks found for ${this.src}.`),
					);
				}

				return;
			}

			if (nonce.isStale() || this.isDisposalError()) {
				return;
			}

			await Promise.all([
				this.videoIteratorManager?.seek({
					newTime,
					localFrame,
					nonce,
					fps: this.fps,
					isPlaying: this.playing,
					continuousPlayback:
						continuesPlayback &&
						this.seekRevision === this.satisfiedSeekRevision,
					seekRevision: this.seekRevision,
				}),
				this.audioIteratorManager?.seek({
					newTime: this.ramp ? unloopedNewTime : newTime,
					unloopedNewTime,
					nonce,
					playbackRate: this.playbackRate * this.globalPlaybackRate,
					localPlaybackRate: this.playbackRate,
					getTargetTime: this.getTargetTime,
					logLevel: this.logLevel,
					loop: this.loop,
					trimBefore: this.trimBefore,
					trimAfter: this.trimAfter,
					sequenceOffset: this.sequenceOffset,
					sequenceDurationInFrames: this.sequenceDurationInFrames,
					fps: this.fps,
					scheduleAudioNode: this.scheduleAudioNode,
					getAudioContextCurrentTimeMockedInTest: () =>
						this.sharedAudioContext!.audioContext.currentTime,
				}),
			]);
			// A tick queued after a superseded seek must still perform that seek.
			if (!nonce.isStale()) {
				this.satisfiedSeekRevision = this.seekRevision;
			}
		} catch (error) {
			if (this.isDisposalError()) {
				return;
			}

			// Seeks are serialized: a newer nonce does not replace the iterator
			// whose read failed. Ignoring the error would leave queued seeks using
			// an exhausted iterator and displaying its last frame indefinitely.
			this.reportTerminalError(error as Error);
		}
	}

	public prefetchVideoFrame(time: number): void {
		// Let the current seek claim its samples before advancing the queue.
		const pending = this.seekPromiseChain;
		pending
			.then(() => {
				if (
					pending !== this.seekPromiseChain ||
					this.isDisposalError() ||
					!this.playing ||
					this.videoIteratorManager?.isCatchingUp() ||
					time >= this.getMediaEndTimestamp()
				) {
					return;
				}

				this.videoIteratorManager?.getVideoFrameIterator()?.prefetch(time);
			})
			.catch((error) => this.reportTerminalError(error));
	}

	public play(): void {
		if (this.playing || this.terminalError) {
			return;
		}

		this.playing = true;

		this.drawDebugOverlay();
	}

	private delayPlaybackHandleIfNotPremounting = () => {
		return this.premountAwareDelayPlayback.createHandle();
	};

	public pause(mediaPlayerReady: boolean): void {
		if (!this.playing) {
			return;
		}

		this.playing = false;
		this.videoIteratorManager?.getVideoFrameIterator()?.stopPrefetch();
		this.drawDebugOverlay();
		// During initialization the first ready seek supplies the latest time.
		// Once ready, a same-frame pause needs its own seek while catching up.
		if (mediaPlayerReady && this.videoIteratorManager?.isCatchingUp()) {
			this.seekTo(this.lastRequestedTime, this.lastTimelineSeek).catch(
				(error) => this.reportTerminalError(error),
			);
		}
	}

	public setAudioState(muted: boolean, volume: number): void {
		const wasMuted = this.muted;
		this.muted = muted;
		this.volume = volume;
		this.audioIteratorManager?.setAudioState(muted, volume);

		if (!muted && volume > 0 && this.deferredAudioError) {
			const error = this.deferredAudioError;
			this.deferredAudioError = null;
			this.reportTerminalError(error);
			return;
		}

		if (
			wasMuted &&
			!muted &&
			!this.audioInitialized &&
			this.sharedAudioContext
		) {
			this.seekTo(this.lastRequestedTime, this.lastTimelineSeek).catch(
				(error) => this.reportTerminalError(error),
			);
		}
	}

	private getTrimmedTime(unloopedTimeInSeconds: number): number | null {
		if (this.ramp) {
			const {sourceFrame} = this.ramp.positionAt(
				unloopedTimeInSeconds * this.fps,
				this.totalDuration ?? null,
			);
			return this.getStartTime() + sourceFrame / this.fps;
		}

		return getTimeInSeconds({
			unloopedTimeInSeconds,
			playbackRate: this.playbackRate,
			loop: this.loop,
			trimBefore: this.trimBefore,
			trimAfter: this.trimAfter,
			mediaDurationInSeconds: this.totalDuration ?? null,
			fps: this.fps,
			ifNoMediaDuration: 'infinity',
			src: this.src,
		});
	}

	public async setTrimRange(
		trimBefore: number | undefined,
		trimAfter: number | undefined,
		unloopedTimeInSeconds: number,
	): Promise<void> {
		if (this.trimBefore !== trimBefore || this.trimAfter !== trimAfter) {
			this.trimBefore = trimBefore;
			this.trimAfter = trimAfter;
			this.audioIteratorManager?.destroyIterator();
			await this.seekTo(unloopedTimeInSeconds, 'discontinuity');
		}
	}

	public setMaxCanvasSinkFrameSize(
		size: MaxCanvasSinkFrameSize | null,
		isTimelinePlaying: boolean,
	): void {
		if (
			size?.width === this.maxCanvasSinkFrameSize?.width &&
			size?.height === this.maxCanvasSinkFrameSize?.height
		) {
			return;
		}

		this.maxCanvasSinkFrameSize = size;
		this.videoIteratorManager?.setMaxCanvasSinkFrameSize(
			size,
			!isTimelinePlaying,
		);
		if (!isTimelinePlaying) {
			this.seekTo(this.lastRequestedTime, this.lastTimelineSeek).catch(
				(error) => this.reportTerminalError(error),
			);
		}
	}

	public setDebugOverlay(debugOverlay: boolean): void {
		this.debugOverlay = debugOverlay;
	}

	public async setPlaybackRate(
		rate: number,
		unloopedTimeInSeconds: number,
		ramp: MediaTiming | null,
	): Promise<void> {
		const previous = this.ramp;
		const previousRate = this.playbackRate;
		this.ramp = ramp;
		this.playbackRate = rate;
		let changed = previousRate !== rate || Boolean(previous) !== Boolean(ramp);
		if (previous && ramp && previous !== ramp) {
			// A new inline callback need not invalidate the already queued audio.
			// Compare its actual windows and use the new callback for future reads.
			const until =
				this.audioIteratorManager
					?.getAudioBufferIterator()
					?.guessNextTimestamp() ?? unloopedTimeInSeconds;
			const duration = this.totalDuration ?? null;
			const first = unloopedTimeInSeconds * this.fps;
			const end = Math.min(
				previous.durationInFrames,
				ramp.durationInFrames,
				Math.max(first + 1, until * this.fps),
			);
			for (let frame = first; frame < end; frame++) {
				const length = Math.min(1, end - frame);
				const request = {output: frame, length, duration, includeAudio: true};
				const before = previous.getWindows(request);
				const after = ramp.getWindows(request);
				if (
					before.length !== after.length ||
					before.some(
						(part, i) =>
							part.position !== after[i].position ||
							part.restart !== after[i].restart ||
							part.start !== after[i].start ||
							part.length !== after[i].length ||
							part.playbackRate !== after[i].playbackRate ||
							part.toneFrequency !== after[i].toneFrequency,
					)
				) {
					changed = true;
					break;
				}
			}
		}

		if (changed) {
			this.audioIteratorManager?.destroyIterator();
			await this.seekTo(unloopedTimeInSeconds, 'discontinuity');
		}
	}

	public async setToneFrequency(
		toneFrequency: number,
		unloopedTimeInSeconds: number,
	): Promise<void> {
		if (this.toneFrequency !== toneFrequency) {
			this.toneFrequency = toneFrequency;
			if (!this.audioIteratorManager) {
				return;
			}

			this.audioIteratorManager.setToneFrequency(toneFrequency);
			this.audioIteratorManager.destroyIterator();
			await this.seekTo(unloopedTimeInSeconds, 'discontinuity');
		}
	}

	public async setGlobalPlaybackRate(
		rate: number,
		unloopedTimeInSeconds: number,
	): Promise<void> {
		const previousRate = this.globalPlaybackRate;
		if (previousRate !== rate) {
			this.globalPlaybackRate = rate;
			this.audioIteratorManager?.destroyIterator();
			await this.seekTo(unloopedTimeInSeconds, 'discontinuity');
		}
	}

	public async setFps(
		fps: number,
		unloopedTimeInSeconds: number,
	): Promise<void> {
		const previousFps = this.fps;
		if (previousFps !== fps) {
			this.fps = fps;
			this.audioIteratorManager?.destroyIterator();
			await this.seekTo(unloopedTimeInSeconds, 'discontinuity');
		}
	}

	public setPauseWhenBuffering(pauseWhenBuffering: boolean): void {
		this.pauseWhenBuffering = pauseWhenBuffering;
		this.premountAwareDelayPlayback.setPauseWhenBuffering(pauseWhenBuffering);
	}

	public setIsPremounting(isPremounting: boolean): void {
		this.isPremounting = isPremounting;
		this.premountAwareDelayPlayback.setIsPremounting(isPremounting);
		processNext();
	}

	public setIsPostmounting(isPostmounting: boolean): void {
		this.isPostmounting = isPostmounting;
		this.premountAwareDelayPlayback.setIsPostmounting(isPostmounting);
		processNext();
	}

	public async setLoop(
		loop: boolean,
		unloopedTimeInSeconds: number,
	): Promise<void> {
		const previousLoop = this.loop;
		if (previousLoop !== loop) {
			this.loop = loop;
			this.audioIteratorManager?.destroyIterator();
			await this.seekTo(unloopedTimeInSeconds, 'discontinuity');
		}
	}

	public async setSequenceOffset(
		offset: number,
		unloopedTimeInSeconds: number,
	): Promise<void> {
		const previousOffset = this.sequenceOffset;
		if (previousOffset !== offset) {
			this.sequenceOffset = offset;
			this.audioIteratorManager?.destroyIterator();
			await this.seekTo(unloopedTimeInSeconds, 'discontinuity');
		}
	}

	public async setSequenceDurationInFrames(
		sequenceDurationInFrames: number,
		unloopedTimeInSeconds: number,
	): Promise<void> {
		const previousDuration = this.sequenceDurationInFrames;
		if (previousDuration !== sequenceDurationInFrames) {
			this.sequenceDurationInFrames = sequenceDurationInFrames;
			this.audioIteratorManager?.destroyIterator();
			await this.seekTo(unloopedTimeInSeconds, 'discontinuity');
		}
	}

	public async dispose(): Promise<void> {
		// Guard against double-dispose: releasing the shared Input twice would
		// over-decrement its ref count and tear it down while other players still
		// use it.
		if (this.disposed) {
			return;
		}

		this.disposed = true;
		// Cancel pending paints before waiting for initialization to settle.
		this.nonceManager.createAsyncOperation();
		this.videoIteratorManager?.destroy();
		this.audioIteratorManager?.dispose();
		this.premountAwareDelayPlayback.dispose();
		// Release before awaiting startup: disposing the last lease cancels a
		// stalled read, while other players keep their shared Input alive.
		this.releaseInput();

		if (this.initializationPromise) {
			try {
				// Reclaim any manager whose creation was already in flight.
				await this.initializationPromise;
			} catch {
				// Ignore initialization errors during disposal
			}
		}

		this.videoIteratorManager?.destroy();
		this.audioIteratorManager?.dispose();
	}

	private getTargetTime = (
		mediaTimestamp: number,
		currentTime: number,
	): number | null => {
		if (!this.sharedAudioContext) {
			throw new Error('Shared audio context not found');
		}

		const timeInSeconds =
			this.playing || this.isPremounting || this.isPostmounting
				? (currentTime - this.sharedAudioContext.audioSyncAnchor.value) *
						this.globalPlaybackRate -
					this.sequenceOffset
				: this.lastRequestedTime;

		// When looping, the audio iterator emits timestamps that continue
		// monotonically across loop iterations, while the looped media time
		// wraps at every iteration. Comparing against the wrapped time would
		// schedule each chunk one loop duration later per iteration. Use the
		// anchor established when the iterator was started to convert the
		// current time into the same continuous frame instead.
		const anchor = this.loop
			? (this.audioIteratorManager?.getCurrentAnchor() ?? null)
			: null;

		const localTime = this.ramp
			? timeInSeconds
			: anchor
				? anchorToContinuousTime({
						anchor,
						unloopedTimeInSeconds: timeInSeconds,
						playbackRate: this.playbackRate,
					})
				: this.getTrimmedTime(timeInSeconds);

		if (localTime === null) {
			return null;
		}

		const targetTime =
			(mediaTimestamp - localTime) /
			(this.playbackRate * this.globalPlaybackRate);

		return targetTime;
	};

	private scheduleAudioNode = (
		node: AudioBufferSourceNode,
		mediaTimestamp: number,
		originalUnloopedMediaTimestamp: number,
		sourceOffsetInSeconds: number,
		sourceDurationInSeconds: number,
	): ScheduleAudioNodeResult => {
		if (!this.sharedAudioContext) {
			throw new Error('Shared audio context not found');
		}

		const targetTime = this.getTargetTime(
			mediaTimestamp,
			this.sharedAudioContext.audioContext.currentTime,
		);
		const combinedPlaybackRate = this.playbackRate * this.globalPlaybackRate;
		if (targetTime === null) {
			return {
				type: 'not-started',
				reason:
					'no target for' +
					mediaTimestamp.toFixed(3) +
					',' +
					this.sharedAudioContext.audioContext.currentTime.toFixed(3),
			};
		}

		const sequenceStartTime = this.ramp ? 0 : this.getStartTime();

		const offset = getTrimStartForAudioNode({
			mediaTimestamp,
			targetTime,
			sequenceStartTime,
			combinedPlaybackRate,
			sourceStartOffsetInSeconds: sourceOffsetInSeconds,
		});

		const duration = getDurationOfNode({
			sourceDurationInSeconds,
			sourceOffsetInSeconds,
			offset,
		});

		const scheduledTime = getScheduledTime({
			mediaTimestamp,
			targetTime,
			sequenceStartTime,
			currentTime: this.sharedAudioContext.audioContext.currentTime,
		});

		return this.sharedAudioContext.scheduleAudioNode({
			node,
			mediaTimestamp,
			sourceOffset: sourceOffsetInSeconds,
			scheduledTime,
			duration,
			offset,
			originalUnloopedMediaTimestamp,
		});
	};

	public setVideoFrameCallback(callback: OnVideoFrame | null) {
		this.onVideoFrameCallback = callback;
	}

	public setCanvasUpdateCallback(
		callback: ((canvas: HTMLCanvasElement) => void) | null,
	) {
		this.onCanvasUpdated = callback;
		this.videoIteratorManager?.setCanvasUpdateCallback(callback);
	}

	public async redrawVideoEffects(target: VideoFrameMetadata): Promise<void> {
		const nonce = this.nonceManager.getCurrentNonce();
		// A seek can recycle the source canvas once the redraw finishes.
		const redraw = this.seekPromiseChain.then(() => {
			if (!nonce.isStale()) {
				return this.videoIteratorManager?.redrawCurrentFrame(target, nonce);
			}
		});
		this.seekPromiseChain = redraw.catch(() => undefined);
		await redraw;
	}

	private drawDebugOverlay = () => {
		if (!this.debugOverlay) return;
		if (this.context && this.canvas) {
			drawPreviewOverlay({
				context: this.context,
				audioTime: this.sharedAudioContext?.audioContext.currentTime ?? null,
				audioContextState: this.sharedAudioContext?.audioContext.state ?? null,
				audioSyncAnchor: this.sharedAudioContext?.audioSyncAnchor ?? null,
				audioIteratorManager: this.audioIteratorManager,
				playing: this.playing,
				videoIteratorManager: this.videoIteratorManager,
				playbackRate: this.playbackRate * this.globalPlaybackRate,
			});
		}
	};

	public audioSyncAnchorChanged = async (unloopedTimeInSeconds: number) => {
		if (!this.audioIteratorManager) {
			return;
		}

		if (
			this.audioIteratorManager.rescheduleAudio(
				this.ramp
					? unloopedTimeInSeconds
					: this.getTrimmedTime(unloopedTimeInSeconds),
				unloopedTimeInSeconds,
				this.playbackRate,
				this.loop,
			)
		) {
			return;
		}

		// An anchor can change while paused, when no frame update will restart
		// scheduling. Refill the queue against the new anchor immediately.
		// Re-anchoring is not navigation. Preserve the captured revision so an
		// outstanding explicit seek still takes the restart path, but don't let
		// an audio-clock pause turn ordinary video catch-up into a scrub.
		const intent = this.lastTimelineSeek;
		await this.seekTo(
			unloopedTimeInSeconds,
			intent === null ? null : {...intent, playing: true},
		);
	};
}
