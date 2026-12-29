import type {InputVideoTrack, WrappedCanvas} from 'mediabunny';
import {EncodedPacketSink, VideoSampleSink} from 'mediabunny';
import type {
	EffectChainState,
	EffectDefinitionAndStack,
	LogLevel,
} from 'remotion';
import {Internals} from 'remotion';
import {
	drawStableFrame,
	getStableEffectSource,
	getStableFrameSize,
} from './canvas-ahead-of-time';
import type {DelayPlaybackIfNotPremounting} from './delay-playback-if-not-premounting';
import {roundTo4Digits} from './helpers/round-to-4-digits';
import {isCodecReclaimedError} from './is-type-of-error';
import type {Nonce} from './nonce-manager';
import {makePrewarmedVideoIteratorCache} from './prewarm-iterator-for-looping';
import type {PreviewFrameResize} from './resize-preview-sample';
import {shouldAdvanceVideoIterator} from './should-advance-video-iterator';
import type {
	MaxCanvasSinkFrameSize,
	OnVideoFrame,
	VideoFrameMetadata,
} from './video/props';
import {
	createVideoIterator,
	type VideoIterator,
} from './video/video-preview-iterator';

const {runEffectChain} = Internals;

export const isSequentialMediaTimeAdvance = ({
	previousTime,
	newTime,
	fps,
	playbackRate,
	isPlaying,
}: {
	previousTime: number;
	newTime: number;
	fps: number;
	playbackRate: number;
	isPlaying: boolean;
}) => {
	if (!isPlaying || newTime < previousTime) {
		return false;
	}

	// Legacy fallback for hosts without explicit preview seek intent.
	const maximumSequentialAdvance = Math.abs(playbackRate) / fps;
	return (
		roundTo4Digits(newTime - previousTime) <=
		roundTo4Digits(maximumSequentialAdvance)
	);
};

type IteratorStart = {
	time: number;
	localFrame: number;
	nonce: Nonce;
	seekRevision: number;
	catchUp: boolean;
};

type DrawnFrame = VideoFrameMetadata & {
	frame: WrappedCanvas;
};

export const videoIteratorManager = async ({
	getIsDisposed,
	delayPlaybackHandleIfNotPremounting,
	canvas,
	context,
	drawDebugOverlay,
	logLevel,
	getOnVideoFrameCallback,
	videoTrack,
	getLoopSegmentMediaEndTimestamp,
	getStartTime,
	getIsLooping,
	getEffects,
	getEffectChainState,
	maxCanvasSinkFrameSize,
	getCatchesUp,
	getIsPlaying,
}: {
	getIsDisposed: () => boolean;
	videoTrack: InputVideoTrack;
	delayPlaybackHandleIfNotPremounting: () => DelayPlaybackIfNotPremounting;
	context: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
	canvas: OffscreenCanvas | HTMLCanvasElement | null;
	getOnVideoFrameCallback: () => OnVideoFrame | null;
	logLevel: LogLevel;
	drawDebugOverlay: () => void;
	getLoopSegmentMediaEndTimestamp: () => number;
	getStartTime: () => number;
	getIsLooping: () => boolean;
	getEffects: () => EffectDefinitionAndStack<unknown>[];
	getEffectChainState: (
		width: number,
		height: number,
	) => EffectChainState | null;
	maxCanvasSinkFrameSize: MaxCanvasSinkFrameSize | null;
	getCatchesUp: () => boolean;
	getIsPlaying: () => boolean;
}) => {
	let videoIteratorsCreated = 0;
	let videoFrameIterator: VideoIterator | null = null;
	let framesRendered = 0;
	let currentDelayHandle: {unblock: () => void} | null = null;
	let lastDrawnFrame: DrawnFrame | null = null;
	let lastPlainFrameTime: number | null | undefined;
	let currentSeek: number | null = null;
	let lastPaintedEffects: EffectDefinitionAndStack<unknown>[] = [];
	let lastPaintedEffectChainState: EffectChainState | null = null;
	let lastCompletedEffectPaint: {
		frame: WrappedCanvas;
		effects: EffectDefinitionAndStack<unknown>[];
		chainState: EffectChainState;
	} | null = null;
	let destroyed = false;
	let onCanvasUpdated: ((canvas: HTMLCanvasElement) => void) | null = null;
	let pendingEffectRun: {
		state: EffectChainState;
		runId: number;
		effects: EffectDefinitionAndStack<unknown>[];
		nonce: Nonce | null;
	} | null = null;

	const cancelStaleEffect = (replaceEffects: boolean) => {
		if (
			pendingEffectRun &&
			(destroyed ||
				pendingEffectRun.nonce?.isStale() ||
				(replaceEffects && pendingEffectRun.effects !== getEffects())) &&
			pendingEffectRun.state.currentRunId === pendingEffectRun.runId
		) {
			pendingEffectRun.state.currentRunId++;
		}
	};

	const clearLastDrawnFrame = () => {
		lastDrawnFrame = null;
		if (lastPlainFrameTime !== undefined) {
			lastPlainFrameTime = null;
		}

		lastCompletedEffectPaint = null;
	};

	const displayWidth = await videoTrack.getDisplayWidth();
	const displayHeight = await videoTrack.getDisplayHeight();
	if (canvas && !getIsDisposed()) {
		if (canvas.width !== displayWidth || canvas.height !== displayHeight) {
			lastPlainFrameTime = null;
			canvas.width = displayWidth;
			canvas.height = displayHeight;
		}
	}

	let currentMaxCanvasSinkFrameSize = maxCanvasSinkFrameSize;
	const getFrameSize = (): PreviewFrameResize | null => {
		const maxWidth = currentMaxCanvasSinkFrameSize?.width ?? Infinity;
		const maxHeight = currentMaxCanvasSinkFrameSize?.height ?? Infinity;
		return maxWidth / displayWidth < Math.min(1, maxHeight / displayHeight)
			? {axis: 'width', size: maxWidth}
			: maxHeight < displayHeight
				? {axis: 'height', size: maxHeight}
				: null;
	};

	const videoSink = new VideoSampleSink(videoTrack);
	const packetSink = new EncodedPacketSink(videoTrack);
	const timeResolution = await videoTrack.getTimeResolution();

	const prewarmedVideoIteratorCache = makePrewarmedVideoIteratorCache(
		videoSink,
		timeResolution,
		getFrameSize,
	);

	const releaseSampleSink = Internals.registerMediabunnySink(videoTrack.input);
	const releasePacketSink = Internals.registerMediabunnySink(videoTrack.input);

	// Buffered frames may still have the previous preview size after a resize.
	// The effect chain overrides these defaults when effectsOutputSize is set.
	const getFrameEffectState = (frame: WrappedCanvas) => {
		if (!currentMaxCanvasSinkFrameSize) {
			return getEffectChainState(displayWidth, displayHeight);
		}

		const {width, height} = getStableFrameSize(frame);
		return getEffectChainState(width, height);
	};

	const paintFrame = async (
		frame: WrappedCanvas,
		mediaTime: number,
		nonce: Nonce | null,
	): Promise<boolean> => {
		if (destroyed) {
			return false;
		}

		if (context && canvas) {
			lastPlainFrameTime = null;
			const effects = getEffects();
			const chainState = getFrameEffectState(frame);
			if (
				effects.length > 0 &&
				chainState &&
				canvas instanceof HTMLCanvasElement
			) {
				if (
					lastCompletedEffectPaint?.frame === frame &&
					lastCompletedEffectPaint.effects === effects &&
					lastCompletedEffectPaint.chainState === chainState
				) {
					lastPaintedEffects = effects;
					lastPaintedEffectChainState = chainState;
					return true;
				}

				lastCompletedEffectPaint = null;
				const firstEnabledEffect = effects.find(
					(effect) => !(effect.params as {disabled?: boolean}).disabled,
				);
				const source = getStableEffectSource(frame, {
					effectSize: chainState,
					width: canvas.width,
					height: canvas.height,
					allowDirectSource:
						!firstEnabledEffect ||
						firstEnabledEffect.definition.backend === '2d',
				});

				const run = {
					state: chainState,
					runId: chainState.currentRunId + 1,
					effects,
					nonce,
				};
				pendingEffectRun = run;
				try {
					const completed = await runEffectChain({
						state: chainState,
						source,
						effects,
						output: canvas,
						width: canvas.width,
						height: canvas.height,
					});
					if (
						!completed ||
						pendingEffectRun !== run ||
						chainState.currentRunId !== run.runId
					) {
						return false;
					}

					lastCompletedEffectPaint = {frame, effects, chainState};
					lastPaintedEffects = effects;
					lastPaintedEffectChainState = chainState;
					return true;
				} finally {
					if (pendingEffectRun === run) {
						pendingEffectRun = null;
					}
				}
			} else {
				lastCompletedEffectPaint = null;
				context.clearRect(0, 0, canvas.width, canvas.height);
				drawStableFrame(context, frame, canvas.width, canvas.height);
				if (effects.length === 0) {
					lastPlainFrameTime = mediaTime;
				}

				lastPaintedEffects = effects;
				lastPaintedEffectChainState = chainState;
			}
		}

		return true;
	};

	const notifyFramePainted = ({frame, localFrame, mediaTime}: DrawnFrame) => {
		framesRendered++;
		drawDebugOverlay();
		if (onCanvasUpdated !== null && canvas instanceof HTMLCanvasElement) {
			onCanvasUpdated(canvas);
		}

		getOnVideoFrameCallback()?.(frame.canvas, {localFrame, mediaTime});
	};

	const drawFrame = async (
		picture: DrawnFrame,
		nonce: Nonce | null,
	): Promise<boolean> => {
		const {frame, mediaTime} = picture;
		const painted = await paintFrame(frame, mediaTime, nonce);
		if (destroyed || nonce?.isStale()) {
			return false;
		}

		lastDrawnFrame = picture;
		if (!painted) {
			// The replacement redraw will use this decoded frame.
			currentSeek = mediaTime;
			return false;
		}

		notifyFramePainted(picture);

		Internals.Log.trace(
			{logLevel, tag: '@remotion/media'},
			`[MediaPlayer] Drew frame ${frame.timestamp.toFixed(3)}s`,
		);
		return true;
	};

	const redrawCurrentFrame = async (
		target: VideoFrameMetadata,
		nonce: Nonce | null,
	): Promise<void> => {
		if (!lastDrawnFrame) {
			return;
		}

		const {frame, mediaTime} = lastDrawnFrame;
		if (context && canvas) {
			// Once the player becomes ready, an effects redraw is requested even
			// though the initial paint already used the current effects. Skip it
			// so that onVideoFrame does not report the same frame twice.
			const effects = getEffects();
			const chainState = getFrameEffectState(frame);
			if (
				effects === lastPaintedEffects &&
				chainState === lastPaintedEffectChainState &&
				(effects.length === 0 || lastCompletedEffectPaint?.frame === frame)
			) {
				return;
			}
		}

		if (
			lastDrawnFrame.localFrame !== target.localFrame &&
			roundTo4Digits(mediaTime) === roundTo4Digits(target.mediaTime)
		) {
			lastDrawnFrame = {frame, ...target};
		}

		const picture = lastDrawnFrame;
		const painted = await paintFrame(frame, picture.mediaTime, nonce);
		if (!painted || destroyed || nonce?.isStale()) {
			return;
		}

		notifyFramePainted(picture);

		Internals.Log.trace(
			{logLevel, tag: '@remotion/media'},
			`[MediaPlayer] Redrew frame ${frame.timestamp.toFixed(3)}s with updated effects`,
		);
	};

	let catchUpTarget: {seekRevision: number; lastTime: number} | null = null;

	let pendingStart: {controller: AbortController; time: number} | null = null;
	let scrubIdleTimer: ReturnType<typeof setTimeout> | undefined;
	const startVideoIterator = async (
		{time, localFrame, nonce, seekRevision, catchUp}: IteratorStart,
		retryReclaimed: boolean,
		initialFrame: 'draw' | 'advance',
	): Promise<void> => {
		clearLastDrawnFrame();
		videoFrameIterator?.destroy();
		videoFrameIterator = null;
		catchUpTarget = catchUp ? {seekRevision, lastTime: time} : null;
		currentSeek = null;
		using delayHandle = delayPlaybackHandleIfNotPremounting();
		currentDelayHandle = delayHandle;

		const controller = new AbortController();
		pendingStart = {controller, time};
		const open = () =>
			createVideoIterator(time, prewarmedVideoIteratorCache, controller.signal);
		let iterator: VideoIterator;
		try {
			try {
				iterator = await open();
			} catch (error) {
				if (!retryReclaimed || !isCodecReclaimedError(error)) throw error;
				prewarmedVideoIteratorCache.clear();
				if (destroyed || nonce.isStale()) return;
				iterator = await open();
			}
		} catch (error) {
			if (controller.signal.aborted) return;
			throw error;
		} finally {
			clearTimeout(scrubIdleTimer);
			pendingStart = null;
		}

		if (controller.signal.aborted) {
			iterator.destroy();
			return;
		}

		videoIteratorsCreated++;
		if (destroyed) {
			iterator.destroy();
			return;
		}

		videoFrameIterator = iterator;
		if (iterator.isDestroyed() || initialFrame === 'advance') {
			return;
		}

		if (catchUp || (getIsPlaying() && getCatchesUp())) {
			catchUpTarget ??= {seekRevision, lastTime: time};
			return;
		}

		// During paused scrubbing every decode may be superseded before it lands.
		// Draw it anyway so the preview updates while dragging.
		currentSeek = time;
		if (iterator.initialFrame) {
			await drawFrame(
				{frame: iterator.initialFrame, localFrame, mediaTime: time},
				null,
			);
		}
	};

	const seek = async ({
		newTime,
		localFrame,
		nonce,
		fps,
		isPlaying,
		continuousPlayback,
		seekRevision,
	}: {
		newTime: number;
		localFrame: number;
		nonce: Nonce;
		fps: number;
		isPlaying: boolean;
		continuousPlayback: boolean;
		seekRevision: number;
	}) => {
		const catchUp = isPlaying && getCatchesUp();
		const restartIterator = (retryReclaimed: boolean) =>
			startVideoIterator(
				{time: newTime, localFrame, nonce, seekRevision, catchUp},
				retryReclaimed,
				'draw',
			);

		if (!catchUp) {
			catchUpTarget = null;
		}

		if (catchUpTarget) {
			if (
				seekRevision !== catchUpTarget.seekRevision ||
				roundTo4Digits(newTime) < roundTo4Digits(catchUpTarget.lastTime)
			) {
				await restartIterator(true);
				return;
			}

			catchUpTarget.lastTime = newTime;
		}

		if (!videoFrameIterator) {
			// The previous iterator failed to start, or was discarded after its
			// decoder was reclaimed by a seek that was then superseded.
			if (!destroyed) {
				await restartIterator(true);
			}

			return;
		}

		if (
			currentSeek !== null &&
			roundTo4Digits(currentSeek) === roundTo4Digits(newTime)
		) {
			if (!lastDrawnFrame) {
				return;
			}

			// A loop can map a new composition frame to the same media time
			// while its effect parameters or output size have changed.
			const {frame} = lastDrawnFrame;
			const target = {localFrame, mediaTime: newTime};
			const effects = getEffects();
			const chainState = canvas ? getFrameEffectState(frame) : null;
			if (
				(effects !== lastPaintedEffects ||
					chainState !== lastPaintedEffectChainState) &&
				(effects.length > 0 || lastPaintedEffects.length > 0)
			) {
				await redrawCurrentFrame(target, null);
			} else if (lastDrawnFrame.localFrame !== localFrame) {
				lastDrawnFrame = {frame, ...target};
				getOnVideoFrameCallback()?.(frame.canvas, target);
			}

			return;
		}

		// A speed ramp may cross a loop boundary between two output frames.
		// Start from the warm decoder at the trim point, then seek normally
		// so only the sample at the actual wrapped time is painted.
		const loopStart = !catchUpTarget && getIsLooping() ? getStartTime() : null;
		const advanceFromLoopStart =
			loopStart !== null &&
			continuousPlayback &&
			currentSeek !== null &&
			newTime < currentSeek &&
			newTime >= loopStart &&
			prewarmedVideoIteratorCache.hasPrewarmed(loopStart);
		if (advanceFromLoopStart) {
			await startVideoIterator(
				{time: loopStart, localFrame, nonce, seekRevision, catchUp},
				true,
				'advance',
			);
			if (!videoFrameIterator || nonce.isStale() || destroyed) return;
		}

		if (loopStart !== null && getLoopSegmentMediaEndTimestamp() - newTime < 1) {
			prewarmedVideoIteratorCache.prewarmIteratorForLooping({
				timeToSeek: loopStart,
			});
		}

		const iterator = videoFrameIterator;
		let checkedKeyframe = false;
		const pending: {
			handle: DelayPlaybackIfNotPremounting | null;
			waitedSince: number | null;
		} = {
			handle: null,
			waitedSince: null,
		};
		try {
			const result = await iterator
				.tryToSatisfySeek(newTime, {
					pendingFrameBehavior:
						catchUpTarget || (continuousPlayback && !advanceFromLoopStart)
							? 'wait'
							: (bufferedUntil, signal) => {
									checkedKeyframe = true;
									return shouldAdvanceVideoIterator({
										signal,
										packetSink,
										timeResolution,
										targetTimestamp: newTime,
										bufferedUntil,
									});
								},
					onWait: () => {
						if (catchUpTarget) {
							pending.waitedSince ??= performance.now();
						}

						pending.handle ??= delayPlaybackHandleIfNotPremounting();
						currentDelayHandle = pending.handle;
					},
					shouldContinue: () => !nonce.isStale() && !iterator.isDestroyed(),
				})
				.catch((error: unknown) => {
					if (isCodecReclaimedError(error)) {
						return {type: 'decoder-reclaimed' as const};
					}

					throw error;
				});

			if (result.type === 'decoder-reclaimed') {
				Internals.Log.verbose(
					{logLevel, tag: '@remotion/media'},
					`[MediaPlayer] Video decoder was reclaimed, recreating it at ${newTime.toFixed(3)}s`,
				);
				// Prewarmed loop iterators were idle as well, so their decoders are
				// likely reclaimed too.
				prewarmedVideoIteratorCache.clear();
				iterator.destroy();
				clearLastDrawnFrame();
				videoFrameIterator = null;
				currentSeek = null;
				if (destroyed || nonce.isStale()) {
					return;
				}

				pending.handle?.unblock();
				pending.handle = null;
				currentDelayHandle = null;
				// A single attempt: if the fresh decoder fails as well, the error
				// propagates.
				await restartIterator(false);
				return;
			}

			if (nonce.isStale() || iterator.isDestroyed()) {
				return;
			}

			if (result.type === 'satisfied') {
				if (catchUp && checkedKeyframe) {
					// A forward jump in the same GOP caught up on the existing decoder.
					// Paint on the next tick, when we have the current playhead position.
					catchUpTarget = {seekRevision, lastTime: newTime};
					return;
				}

				if (
					pending.waitedSince !== null &&
					performance.now() - pending.waitedSince >= 1000 / fps
				) {
					return;
				}

				const painted = await drawFrame(
					{frame: result.frame, localFrame, mediaTime: newTime},
					catchUp ? nonce : null,
				);
				if (painted) {
					catchUpTarget = null;
					currentSeek = newTime;
				}

				return;
			}

			if (catchUpTarget) {
				return;
			}

			// The replacement iterator owns its own buffering handle.
			pending.handle?.unblock();
			pending.handle = null;
			currentDelayHandle = null;
			await restartIterator(true);
		} finally {
			pending.handle?.unblock();
			if (currentDelayHandle === pending.handle) {
				currentDelayHandle = null;
			}
		}
	};

	return {
		setCanvasUpdateCallback: (
			callback: ((canvas: HTMLCanvasElement) => void) | null,
		) => {
			onCanvasUpdated = callback;
		},
		startVideoIterator: (options: IteratorStart) =>
			startVideoIterator(options, true, 'draw'),
		cancelStaleEffect,
		// A new seek revision can still need the exact frame being decoded.
		retainPendingFrame: (time: number) => {
			if (!pendingStart || catchUpTarget || pendingStart.time !== time)
				return false;
			clearTimeout(scrubIdleTimer);
			return true;
		},
		cancelPendingFrameWait: (scrubbing: boolean) => {
			const start = pendingStart;
			if (start) {
				clearTimeout(scrubIdleTimer);
				if (scrubbing) {
					// Let one first frame land while targets keep arriving. Once the
					// playhead settles, a stalled start must yield to the final target.
					scrubIdleTimer = setTimeout(() => start.controller.abort(), 100);
				} else {
					start.controller.abort();
				}
			}

			if (videoFrameIterator?.isWaitingForFrame()) {
				videoFrameIterator.destroy();
				videoFrameIterator = null;
				clearLastDrawnFrame();
				currentSeek = null;
			}
		},
		isCatchingUp: () => catchUpTarget !== null,
		getVideoIteratorsCreated: () => videoIteratorsCreated,
		seek,
		destroy: () => {
			if (destroyed) {
				return;
			}

			destroyed = true;
			clearTimeout(scrubIdleTimer);
			pendingStart?.controller.abort();
			onCanvasUpdated = null;
			releaseSampleSink();
			releasePacketSink();
			cancelStaleEffect(false);
			pendingEffectRun = null;
			clearLastDrawnFrame();
			prewarmedVideoIteratorCache.destroy();
			videoFrameIterator?.destroy();
			if (context && canvas && framesRendered > 0) {
				context.clearRect(0, 0, canvas.width, canvas.height);
			}

			if (currentDelayHandle) {
				currentDelayHandle.unblock();
				currentDelayHandle = null;
			}

			videoFrameIterator = null;
		},
		getVideoFrameIterator: () => videoFrameIterator,
		getPlainFrameTime: (copiedFrameTime: number | null) => {
			if (destroyed || pendingEffectRun || lastCompletedEffectPaint) {
				return null;
			}

			return lastPlainFrameTime === undefined
				? copiedFrameTime
				: lastPlainFrameTime;
		},
		drawFrame,
		redrawCurrentFrame,
		setMaxCanvasSinkFrameSize: (
			size: MaxCanvasSinkFrameSize | null,
			redrawPausedFrame: boolean,
		) => {
			currentMaxCanvasSinkFrameSize = size;
			prewarmedVideoIteratorCache.clear();
			if (redrawPausedFrame) {
				clearLastDrawnFrame();
				videoFrameIterator?.destroy();
				videoFrameIterator = null;
			}
		},
		getFramesRendered: () => framesRendered,
	};
};

export type VideoIteratorManager = Awaited<
	ReturnType<typeof videoIteratorManager>
>;
