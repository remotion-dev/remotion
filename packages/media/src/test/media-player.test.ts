import {
	AudioBufferSink,
	Input,
	InputAudioTrack,
	InputVideoTrack,
	VideoSampleSink,
} from 'mediabunny';
import type {EffectDefinitionAndStack} from 'remotion';
import {Internals} from 'remotion';
import {expect, test, vi} from 'vitest';
import {acquireSharedInput} from '../get-shared-input';
import {MediaPlayer} from '../media-player';
import type {SharedAudioContextForMediaPlayer} from '../shared-audio-context-for-media-player';

const makeBufferState = () => {
	const noopBufferState = {
		delayPlayback: () => {
			let unblocked = false;
			return {
				unblock: () => {
					if (!unblocked) {
						unblocked = true;
					}
				},
			};
		},
	};

	return noopBufferState;
};

const makeSharedAudioContext = (): SharedAudioContextForMediaPlayer => {
	const audioContext = new AudioContext();
	return {
		audioContext,
		gainNode: audioContext.createGain(),
		audioSyncAnchor: {value: 0},
		scheduleAudioNode: () => ({
			type: 'started',
			scheduledTime: 0,
		}),
		unscheduleAudioNode: () => {},
	};
};

const makeAudioPlayer = (
	sharedAudioContext: SharedAudioContextForMediaPlayer | null,
	onError: ((error: Error) => void) | null = null,
	tagType: 'audio' | 'video' = 'audio',
	options:
		| (Pick<
				ConstructorParameters<typeof MediaPlayer>[0],
				'canvas' | 'onVideoFrameCallback' | 'src'
		  > &
				Partial<
					Pick<
						ConstructorParameters<typeof MediaPlayer>[0],
						| 'getEffects'
						| 'getEffectChainState'
						| 'bufferState'
						| 'durationInFrames'
						| 'playbackRate'
						| 'globalPlaybackRate'
						| 'pauseWhenBuffering'
						| 'trimBefore'
						| 'trimAfter'
						| 'loop'
					>
				>)
		| null = null,
) => {
	return new MediaPlayer({
		getLocalFrame: null,
		ramp: null,
		canvas: options?.canvas ?? null,
		src:
			options?.src ??
			(tagType === 'audio' ? '/voice-note.m4a' : '/bigbuckbunny.mp4'),
		logLevel: 'error',
		sharedAudioContext,
		loop: options?.loop ?? false,
		trimBefore: options?.trimBefore,
		trimAfter: options?.trimAfter,
		playbackRate: options?.playbackRate ?? 1,
		toneFrequency: 1,
		globalPlaybackRate: options?.globalPlaybackRate ?? 1,
		audioStreamIndex: null,
		fps: 30,
		debugOverlay: false,
		bufferState: options?.bufferState ?? makeBufferState(),
		isPremounting: false,
		isPostmounting: false,
		durationInFrames: options?.durationInFrames ?? 300,
		onVideoFrameCallback: options?.onVideoFrameCallback ?? null,
		playing: false,
		sequenceOffset: 0,
		credentials: undefined,
		requestInit: undefined,
		tagType,
		getEffects: options?.getEffects ?? (() => []),
		getEffectChainState: options?.getEffectChainState ?? (() => null),
		maxCanvasSinkFrameSize: null,
		pauseWhenBuffering: options?.pauseWhenBuffering ?? true,
		catchUpOnStart: null,
		onError,
	});
};

test('audio-only file should initialize without `audioStreamIndex` (regression for #7210)', async () => {
	const player = makeAudioPlayer(makeSharedAudioContext());

	const result = await player.initialize(0, false, 1, null);

	expect(result.type).toBe('success');

	await player.dispose();
});

test('queued playback cannot consume a superseded seek boundary', async () => {
	const player = makeAudioPlayer(null, null, 'video');
	try {
		expect((await player.initialize(0, true, 1, 0)).type).toBe('success');
		const manager = player.videoIteratorManager!;
		await player.seekTo(0, {revision: 0, playing: true});
		await player.seekTo(2, {revision: 0, playing: true});
		expect(manager.getVideoIteratorsCreated()).toBe(1);
		expect(manager.getFramesRendered()).toBeGreaterThan(1);

		// Both requests are enqueued before either executes. The first request
		// goes stale, but the second still needs to establish revision 1.
		const seek = vi.spyOn(manager, 'seek');
		await Promise.all([
			player.seekTo(8, {revision: 1, playing: true}),
			player.seekTo(8.1, {revision: 1, playing: true}),
		]);
		expect(seek).toHaveBeenCalledOnce();
		expect(seek.mock.calls[0][0].continuousPlayback).toBe(false);
		// The 8.1s seek is still in the first GOP.
		expect(manager.getVideoIteratorsCreated()).toBe(1);
		await player.seekTo(8.5, {revision: 1, playing: true});
		expect(seek.mock.calls[1][0].continuousPlayback).toBe(true);
		expect(manager.getVideoIteratorsCreated()).toBe(1);
		await player.seekTo(0, {revision: 1, playing: true});
		expect(manager.getVideoIteratorsCreated()).toBe(2);
	} finally {
		await player.dispose();
	}
});

test('restarts catch-up once when playback ticks supersede a trim change', async () => {
	const player = makeAudioPlayer(null, null, 'video');
	player.setPauseWhenBuffering(false);
	player.play();
	const {samples} = VideoSampleSink.prototype;
	const read = vi.spyOn(VideoSampleSink.prototype, 'samples');

	try {
		expect((await player.initialize(2, true, 1, 5)).type).toBe('success');
		const manager = player.videoIteratorManager!;
		const iteratorsBeforeTrim = manager.getVideoIteratorsCreated();
		const playing = {revision: 5, playing: true};
		let tickDuringDecode: Promise<void> | null = null;
		read.mockImplementationOnce(function (this: VideoSampleSink, ...args) {
			tickDuringDecode = player.seekTo(2 + 2 / 30, playing);
			return samples.apply(this, args);
		});

		await Promise.all([
			player.setTrimRange(30, undefined, 2),
			player.seekTo(2 + 1 / 30, playing),
		]);
		expect(tickDuringDecode).not.toBeNull();
		await tickDuringDecode;
		expect(manager.getVideoIteratorsCreated()).toBe(iteratorsBeforeTrim + 1);
	} finally {
		read.mockRestore();
		await player.dispose();
	}
});

test('restarts start-up catch-up only for an explicit seek', async () => {
	for (const revision of [5, 6]) {
		const player = makeAudioPlayer(null, null, 'video');
		player.setPauseWhenBuffering(false);
		player.play();
		try {
			expect((await player.initialize(4, true, 1, 5)).type).toBe('success');
			const manager = player.videoIteratorManager!;
			const initialIterator = manager.getVideoFrameIterator();

			await player.seekTo(4 + 1 / 30, {revision, playing: true});
			if (revision === 5) {
				expect(manager.getVideoFrameIterator()).toBe(initialIterator);
			} else {
				expect(manager.getVideoFrameIterator()).not.toBe(initialIterator);
				expect(manager.isCatchingUp()).toBe(true);
			}
		} finally {
			await player.dispose();
		}
	}
});

test('decodes at zero gain and restarts audio after muting', async () => {
	const sharedAudioContext = makeSharedAudioContext();
	const mediaGainNodes: GainNode[] = [];
	const createGain = sharedAudioContext.audioContext.createGain.bind(
		sharedAudioContext.audioContext,
	);
	const createGainSpy = vi
		.spyOn(sharedAudioContext.audioContext, 'createGain')
		.mockImplementation(() => {
			const gainNode = createGain();
			mediaGainNodes.push(gainNode);
			return gainNode;
		});
	const player = makeAudioPlayer(sharedAudioContext);

	try {
		const result = await player.initialize(0, false, 0, null);

		expect(result.type).toBe('success');
		expect(mediaGainNodes).toHaveLength(1);
		expect(mediaGainNodes[0].gain.value).toBe(0);
		const manager = player.audioIteratorManager!;
		const iterator = manager.getAudioBufferIterator()!;
		await vi.waitFor(() =>
			expect(manager.getTotalAudioScheduledInSeconds()).toBeGreaterThan(0),
		);

		player.setAudioState(false, 0.25);
		await player.seekTo(0, null);
		expect(mediaGainNodes[0].gain.value).toBe(0.25);
		expect(manager.getAudioBufferIterator()).toBe(iterator);

		player.setAudioState(true, 0.25);
		expect(mediaGainNodes[0].gain.value).toBe(0);
		expect(iterator.isDestroyed()).toBe(true);
		player.setAudioState(false, 0.25);
		await player.seekTo(0, null);
		expect(mediaGainNodes[0].gain.value).toBe(0.25);
		expect(manager.getAudioIteratorsCreated()).toBe(2);
	} finally {
		createGainSpy.mockRestore();
		await player.dispose();
		await sharedAudioContext.audioContext.close();
	}
});

test('keeps the audio iterator through a volume change to zero and back', async () => {
	const sharedAudioContext = makeSharedAudioContext();
	const player = makeAudioPlayer(sharedAudioContext);
	try {
		expect((await player.initialize(0, false, 1, null)).type).toBe('success');
		await player.seekTo(0, null);
		const manager = player.audioIteratorManager!;
		const created = manager.getAudioIteratorsCreated();
		expect(created).toBeGreaterThan(0);

		player.setAudioState(false, 0);
		await player.seekTo(0, null);
		player.setAudioState(false, 1);
		await player.seekTo(0, null);

		expect(manager.getAudioIteratorsCreated()).toBe(created);
	} finally {
		await player.dispose();
		await sharedAudioContext.audioContext.close();
	}
});

test('a muted seek skips audio without holding playback', async () => {
	let holds = 0;
	const bufferState = {
		delayPlayback: () => {
			holds++;
			return {unblock: () => {}};
		},
	};
	const sharedAudioContext = makeSharedAudioContext();
	const player = makeAudioPlayer(sharedAudioContext, null, 'audio', {
		canvas: null,
		onVideoFrameCallback: null,
		src: '/voice-note.m4a',
		bufferState,
	});
	try {
		expect((await player.initialize(0, false, 1, null)).type).toBe('success');
		await player.seekTo(0, null);
		const manager = player.audioIteratorManager!;
		const created = manager.getAudioIteratorsCreated();
		const heldWhileAudible = holds;
		expect(heldWhileAudible).toBeGreaterThan(0);

		player.setAudioState(true, 1);
		await player.seekTo(5, null);
		expect(manager.getAudioIteratorsCreated()).toBe(created);
		expect(holds).toBe(heldWhileAudible);
	} finally {
		await player.dispose();
		await sharedAudioContext.audioContext.close();
	}
});

test('the startup hold follows volume while audio is still loading', async () => {
	let activeBlocks = 0;
	const bufferState = {
		delayPlayback: () => {
			activeBlocks++;
			let unblocked = false;
			return {
				unblock: () => {
					if (!unblocked) {
						unblocked = true;
						activeBlocks--;
					}
				},
			};
		},
	};
	const sharedAudioContext = makeSharedAudioContext();
	const player = makeAudioPlayer(sharedAudioContext, null, 'audio', {
		canvas: null,
		onVideoFrameCallback: null,
		src: '/voice-note.m4a',
		bufferState,
	});
	try {
		expect((await player.initialize(0, false, 1, null)).type).toBe('success');
		await vi.waitFor(() => expect(activeBlocks).toBe(0));

		await player.seekTo(5, null);
		expect(activeBlocks).toBe(1);
		player.setAudioState(false, 0);
		expect(activeBlocks).toBe(0);

		player.setAudioState(false, 1);
		expect(activeBlocks).toBe(1);
		await vi.waitFor(() => expect(activeBlocks).toBe(0));

		player.setAudioState(false, 0);
		player.setAudioState(false, 1);
		expect(activeBlocks).toBe(0);
	} finally {
		await player.dispose();
		await sharedAudioContext.audioContext.close();
	}
});

test.each([
	{mode: 'paused drag', reverse: false, interval: 16, count: 27, decodeMs: 100},
	{
		mode: 'reverse playback',
		reverse: true,
		interval: 33,
		count: 15,
		decodeMs: 125,
	},
])(
	'paints frames during $mode and lands on the last target',
	async ({reverse, interval, count, decodeMs}) => {
		const canvas = document.createElement('canvas');
		const paint = vi.fn();
		const player = makeAudioPlayer(null, null, 'video', {
			src: '/2997fps.webm',
			canvas,
			onVideoFrameCallback: paint,
			pauseWhenBuffering: !reverse,
		});
		const {samples} = VideoSampleSink.prototype;
		const sleep = (ms: number) =>
			new Promise<void>((resolve) => setTimeout(resolve, ms));
		const slow = vi
			.spyOn(VideoSampleSink.prototype, 'samples')
			.mockImplementation(function (this: VideoSampleSink, ...args) {
				const iterator = samples.apply(this, args);
				const next = iterator.next.bind(iterator);
				let first = true;
				iterator.next = async (...params) => {
					if (first) {
						first = false;
						await sleep(decodeMs);
					}

					return next(...params);
				};

				return iterator;
			});
		try {
			expect((await player.initialize(1, true, 1, 0)).type).toBe('success');
			if (reverse) {
				await player.setGlobalPlaybackRate(-1, 1);
				player.play();
			}

			paint.mockClear();
			const seeks: Promise<void>[] = [];
			for (let tick = 1; tick <= count; tick++) {
				await sleep(interval);
				seeks.push(
					player.seekTo(1 - tick / 30, {
						revision: reverse ? 0 : tick,
						playing: reverse,
					}),
				);
			}

			expect(paint.mock.calls.length).toBeGreaterThan(1);
			await Promise.all(seeks);
			expect(player.videoIteratorManager!.getPlainFrameTime(null)).toBeCloseTo(
				1 - count / 30,
			);
		} finally {
			slow.mockRestore();
			await player.dispose();
		}
	},
);

test('seeking away and disposing both unblock a pending video sample', async () => {
	let activeBlocks = 0;
	let sampleBlocked: () => void = () => {};

	const bufferState = {
		delayPlayback: () => {
			activeBlocks++;
			let unblocked = false;
			return {
				unblock: () => {
					if (!unblocked) {
						unblocked = true;
						activeBlocks--;
					}
				},
			};
		},
	};

	const audioContext = new AudioContext();
	const sharedAudioContext: SharedAudioContextForMediaPlayer = {
		audioContext,
		gainNode: audioContext.createGain(),
		audioSyncAnchor: {value: 0},
		scheduleAudioNode: () => ({
			type: 'started',
			scheduledTime: 0,
		}),
		unscheduleAudioNode: () => {},
	};

	const player = new MediaPlayer({
		getLocalFrame: null,
		ramp: null,
		canvas: null,
		src: '/millisecond-keyframe.webm',
		logLevel: 'error',
		sharedAudioContext,
		loop: false,
		trimBefore: undefined,
		trimAfter: undefined,
		playbackRate: 1,
		toneFrequency: 1,
		globalPlaybackRate: 1,
		audioStreamIndex: 0,
		fps: 30,
		debugOverlay: false,
		bufferState,
		isPremounting: false,
		isPostmounting: false,
		durationInFrames: 300,
		onVideoFrameCallback: null,
		playing: false,
		sequenceOffset: 0,
		credentials: undefined,
		requestInit: undefined,
		tagType: 'video',
		getEffects: () => [],
		getEffectChainState: () => null,
		maxCanvasSinkFrameSize: null,
		pauseWhenBuffering: true,
		catchUpOnStart: null,
		onError: null,
	});

	let resume = () => {};
	const gate = new Promise<void>((resolve) => {
		resume = resolve;
	});
	let firstSampleBlocked!: () => void;
	let lateCloses = 0;
	const waitingForFirst = new Promise<void>((resolve) => {
		firstSampleBlocked = resolve;
	});
	const {samples} = VideoSampleSink.prototype;
	const sampleSpy = vi
		.spyOn(VideoSampleSink.prototype, 'samples')
		.mockImplementation(function (this: VideoSampleSink, ...args) {
			const iterator = samples.apply(this, args);
			const next = iterator.next.bind(iterator);
			iterator.next = async (...nextArgs) => {
				const result = await next(...nextArgs);
				if (!result.done && result.value.timestamp >= 0.65) {
					sampleBlocked();
					if (Number(args[0]) >= 0.65) {
						const sample = result.value;
						const close = sample.close.bind(sample);
						sample.close = () => {
							lateCloses++;
							close();
						};

						firstSampleBlocked();
					}

					await gate;
				}

				return result;
			};

			return iterator;
		});
	try {
		expect((await player.initialize(0, false, 1, 0)).type).toBe('success');
		await player.seekTo(0, {revision: 0, playing: true});

		const waitingForSample = new Promise<void>((resolve) => {
			sampleBlocked = resolve;
		});

		const seekPromise = player.seekTo(0.9, {revision: 0, playing: true});

		await waitingForSample;

		expect(activeBlocks).toBeGreaterThan(0);

		const manager = player.videoIteratorManager!;
		const drawn = manager.getFramesRendered();
		await player.seekTo(0.25, {revision: 1, playing: false});
		await seekPromise;
		expect(activeBlocks).toBe(0);
		expect(manager.getFramesRendered()).toBe(drawn + 1);
		const frame = manager.getVideoFrameIterator()!.initialFrame!;
		expect(frame.timestamp).toBeLessThanOrEqual(0.25);
		expect(frame.timestamp + frame.duration).toBeGreaterThan(0.25);

		// This crosses the keyframe at 2.067s and blocks the first sample of a fresh iterator.
		const starting = player.seekTo(2.2, {revision: 2, playing: false});
		await waitingForFirst;
		expect(activeBlocks).toBe(1);
		await player.seekTo(0.1, {revision: 3, playing: false});
		await starting;
		expect(activeBlocks).toBe(0);
		const replacement = manager.getVideoFrameIterator()!.initialFrame!;
		expect(replacement.timestamp).toBeLessThanOrEqual(0.1);
		expect(replacement.timestamp + replacement.duration).toBeGreaterThan(0.1);

		const blockedAgain = new Promise<void>((resolve) => {
			sampleBlocked = resolve;
		});
		const pending = player.seekTo(0.9, {revision: 3, playing: true});
		await blockedAgain;
		await player.dispose();

		expect(activeBlocks).toBe(0);

		resume();
		await pending.catch(() => {});
		await vi.waitFor(() => expect(lateCloses).toBe(1));
	} finally {
		resume();
		sampleSpy.mockRestore();
		await player.dispose();
	}
});

test.each(['video'] as const)(
	'reports a required %s seek failure once and stops playback and seeking',
	async (tagType) => {
		const onError = vi.fn();
		const player = makeAudioPlayer(null, onError);
		const error = new TypeError('Failed to fetch');
		const seek = vi.fn(() => Promise.reject(error));
		player[`${tagType}IteratorManager`] = {
			seek,
			destroy: vi.fn(),
			cancelStaleEffect: vi.fn(),
			retainPendingFrame: vi.fn(() => false),
			cancelPendingFrameWait: vi.fn(),
		} as never;
		player.play();

		await player.seekTo(1, null);
		player.play();
		await player.seekTo(2, null);

		expect(onError).toHaveBeenCalledOnce();
		expect(onError).toHaveBeenCalledWith(error);
		expect(seek).toHaveBeenCalledOnce();
		// Inspect playback state without exposing a new public API for this test.
		// eslint-disable-next-line dot-notation
		expect(player['playing']).toBe(false);
		player[`${tagType}IteratorManager`] = null;
		await player.dispose();
	},
);

test.each(['audio', 'video'] as const)(
	'reports a scheduled audio read failure once for %s playback',
	async (tagType) => {
		const onError = vi.fn();
		const player = makeAudioPlayer(makeSharedAudioContext(), onError, tagType);
		await player.initialize(0, false, 1, null);
		player.audioIteratorManager!.destroyIterator();
		// Observe the existing buffering owner, including scheduler cleanup.
		// eslint-disable-next-line dot-notation
		const delays = player['premountAwareDelayPlayback'];
		const createHandle = delays.createHandle.bind(delays);
		const unblocks = vi.fn();
		vi.spyOn(delays, 'createHandle').mockImplementation(() => {
			const handle = createHandle();
			return {
				...handle,
				unblock: () => {
					unblocks();
					handle.unblock();
				},
			};
		});
		const error = new TypeError('Failed to fetch');
		let rejectRead!: (error: Error) => void;
		const buffers = vi
			.spyOn(AudioBufferSink.prototype, 'buffers')
			.mockImplementation(
				// The read rejects before it can yield an audio buffer.
				// eslint-disable-next-line require-yield
				async function* () {
					await new Promise<void>((_, reject) => {
						rejectRead = reject;
					});
				},
			);
		try {
			await player.seekTo(1, null);
			await vi.waitFor(() => expect(rejectRead).toBeDefined());
			rejectRead(error);

			await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(error));
			player.play();
			await player.seekTo(2, null);
			expect(onError).toHaveBeenCalledOnce();
			expect(unblocks).toHaveBeenCalled();
			expect(buffers).toHaveBeenCalledOnce();
			// eslint-disable-next-line dot-notation
			expect(player['playing']).toBe(false);
		} finally {
			buffers.mockRestore();
			await player.dispose();
		}
	},
);

test('defers a failed audio read at volume 0 until the volume rises', async () => {
	const onError = vi.fn();
	const sharedAudioContext = makeSharedAudioContext();
	const player = makeAudioPlayer(sharedAudioContext, onError);
	const error = new TypeError('Failed to fetch');
	const buffers = vi
		.spyOn(AudioBufferSink.prototype, 'buffers')
		.mockImplementation(
			// eslint-disable-next-line require-yield
			async function* () {
				throw error;
			},
		);
	try {
		await player.initialize(0, false, 0, null);
		await player.seekTo(1, null);
		await vi.waitFor(() => expect(player.audioIteratorManager).toBeNull());
		expect(onError).not.toHaveBeenCalled();
		player.setAudioState(false, 1);
		await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(error));
	} finally {
		buffers.mockRestore();
		await player.dispose();
		await sharedAudioContext.audioContext.close();
	}
});

test('ignores pending seek failures after disposal and skips new seeks', async () => {
	const onError = vi.fn();
	const player = makeAudioPlayer(null, onError);
	let rejectSeek!: (error: Error) => void;
	const seek = vi.fn(
		() =>
			new Promise<void>((_, reject) => {
				rejectSeek = reject;
			}),
	);
	const manager = {
		seek,
		cancelStaleEffect: vi.fn(),
		retainPendingFrame: vi.fn(() => false),
		cancelPendingFrameWait: vi.fn(),
	} as never;
	player.videoIteratorManager = manager;

	const pending = player.seekTo(1, null);
	await vi.waitFor(() => expect(seek).toHaveBeenCalledOnce());
	player.videoIteratorManager = null;
	await player.dispose();
	rejectSeek(new TypeError('Failed to fetch'));
	await pending;
	player.videoIteratorManager = manager;
	await player.seekTo(2, null);

	expect(onError).not.toHaveBeenCalled();
	expect(seek).toHaveBeenCalledOnce();
	player.videoIteratorManager = null;
});

// A disposed initialization must not repaint a canvas reused by its replacement.
test.each(['dimensions', 'first frame', 'effect bridge'] as const)(
	'disposing during %s initialization preserves the replacement picture',
	async (boundary) => {
		let release = () => {};
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		let reached = () => {};
		const held = new Promise<void>((resolve) => {
			reached = resolve;
		});
		const canvas = document.createElement('canvas');
		const chainState = Internals.createEffectChainState(1920, 1080);
		const effects: EffectDefinitionAndStack<unknown>[] = (
			['webgl2', '2d'] as const
		).map((backend) => ({
			memoized: true,
			effectKey: backend,
			params: {},
			definition: {
				type: backend,
				label: backend,
				documentationLink: null,
				backend,
				calculateKey: () => backend,
				schema: {},
				validateParams: () => {},
				setup: () => null,
				cleanup: () => {},
				apply: ({target, source}) => {
					if (backend === 'webgl2') {
						const gl = target.getContext('webgl2')!;
						gl.clearColor(0, 1, 0, 1);
						gl.clear(gl.COLOR_BUFFER_BIT);
					} else {
						target.getContext('2d')!.drawImage(source, 0, 0);
					}
				},
			},
		}));
		const onFrame = vi.fn();
		const oldPlayer = makeAudioPlayer(null, null, 'video', {
			canvas,
			onVideoFrameCallback: onFrame,
			src: '/bigbuckbunny.mp4',
			getEffects: () => (boundary === 'effect bridge' ? effects : []),
			getEffectChainState: () => chainState,
		});
		const replacement = makeAudioPlayer(null, null, 'video', {
			canvas,
			onVideoFrameCallback: null,
			src: '/red-heart-1x.webm',
		});
		const originalWidth = InputVideoTrack.prototype.getDisplayWidth;
		const originalSamples = VideoSampleSink.prototype.samples;
		const originalBitmap = window.createImageBitmap.bind(window);
		const spy =
			boundary === 'dimensions'
				? vi
						.spyOn(InputVideoTrack.prototype, 'getDisplayWidth')
						.mockImplementationOnce(async function (this: InputVideoTrack) {
							const width = await originalWidth.call(this);
							reached();
							await gate;
							return width;
						})
				: boundary === 'effect bridge'
					? vi
							.spyOn(window, 'createImageBitmap')
							.mockImplementationOnce(async (...args) => {
								const bitmap = await originalBitmap(...args);
								reached();
								await gate;
								return bitmap;
							})
					: vi
							.spyOn(VideoSampleSink.prototype, 'samples')
							.mockImplementationOnce(function (
								this: VideoSampleSink,
								...args
							) {
								const iterator = originalSamples.apply(this, args);
								const next = iterator.next.bind(iterator);
								iterator.next = async (...nextArgs) => {
									const frame = await next(...nextArgs);
									reached();
									await gate;
									return frame;
								};

								return iterator;
							});
		const initialization = oldPlayer.initialize(1, true, 1, null);
		let disposal: Promise<void> | null = null;
		const picture = async () => {
			const pixels = canvas
				.getContext('2d')!
				.getImageData(0, 0, canvas.width, canvas.height).data;
			return Array.from(
				new Uint8Array(await crypto.subtle.digest('SHA-256', pixels)),
			);
		};

		try {
			await held;
			disposal = oldPlayer.dispose();
			expect((await replacement.initialize(1, true, 1, null)).type).toBe(
				'success',
			);
			expect(
				replacement.videoIteratorManager!.getFramesRendered(),
			).toBeGreaterThan(0);
			const expected = await picture();
			release();
			await disposal;
			expect(await picture()).toEqual(expected);
			expect(onFrame).not.toHaveBeenCalled();
			expect((await initialization).type).toBe('disposed');
		} finally {
			release();
			await initialization;
			await disposal;
			spy.mockRestore();
			await oldPlayer.dispose();
			await replacement.dispose();
			Internals.cleanupEffectChainState(chainState);
		}
	},
);

test('disposal clears a rendered canvas only once', async () => {
	const canvas = document.createElement('canvas');
	const player = makeAudioPlayer(null, null, 'video', {
		canvas,
		onVideoFrameCallback: null,
		src: '/bigbuckbunny.mp4',
	});
	try {
		expect((await player.initialize(1, true, 1, null)).type).toBe('success');
		const clear = vi.spyOn(canvas.getContext('2d')!, 'clearRect');
		try {
			await player.dispose();
			expect(clear).toHaveBeenCalledOnce();
		} finally {
			clear.mockRestore();
		}
	} finally {
		await player.dispose();
	}
});

// Regression: unsupported audio blocked even the muted video surface.
test('draws muted video with unsupported audio and reports it on unmute', async () => {
	const support = vi
		.spyOn(InputAudioTrack.prototype, 'canDecode')
		.mockResolvedValue(false);
	const errors: Error[] = [];
	let frames = 0;
	const sharedAudioContext = makeSharedAudioContext();
	const player = makeAudioPlayer(
		sharedAudioContext,
		(error) => errors.push(error),
		'video',
		{
			src: '/bigbuckbunny.mp4',
			canvas: document.createElement('canvas'),
			onVideoFrameCallback: () => {
				frames++;
			},
		},
	);
	try {
		expect((await player.initialize(0, true, 1, null)).type).toBe('success');
		expect(frames).toBeGreaterThan(0);
		expect(errors).toHaveLength(0);
		expect(support).not.toHaveBeenCalled();
		expect(player.audioIteratorManager).toBeNull();
		player.setAudioState(false, 1);
		await vi.waitFor(() => expect(errors).toHaveLength(1));
		expect(errors[0].message).toContain('Cannot decode audio');
		player.setAudioState(false, 1);
		expect(errors).toHaveLength(1);
	} finally {
		await player.dispose();
		await sharedAudioContext.audioContext.close();
		support.mockRestore();
	}
});

test('reports unsupported audio at volume 0 once the volume rises', async () => {
	const support = vi
		.spyOn(InputAudioTrack.prototype, 'canDecode')
		.mockResolvedValue(false);
	const errors: Error[] = [];
	const sharedAudioContext = makeSharedAudioContext();
	const player = makeAudioPlayer(
		sharedAudioContext,
		(error) => errors.push(error),
		'video',
		{
			src: '/bigbuckbunny.mp4',
			canvas: document.createElement('canvas'),
			onVideoFrameCallback: null,
		},
	);
	try {
		expect((await player.initialize(0, false, 0, null)).type).toBe('success');
		expect(errors).toHaveLength(0);
		player.setAudioState(true, 1);
		player.setAudioState(false, 0);
		expect(errors).toHaveLength(0);
		player.setAudioState(false, 0.5);
		expect(errors).toHaveLength(1);
		expect(errors[0].message).toContain('Cannot decode audio');
		player.setAudioState(false, 1);
		expect(errors).toHaveLength(1);
	} finally {
		await player.dispose();
		await sharedAudioContext.audioContext.close();
		support.mockRestore();
	}
});

test.each([
	{shared: false, boundary: 'format'},
	{shared: true, boundary: 'format'},
	{shared: false, boundary: 'tracks'},
	{shared: true, boundary: 'tracks'},
])(
	'disposing during $boundary releases buffering and only its input lease (shared: $shared)',
	async ({shared, boundary}) => {
		let release = () => {};
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		let reached = () => {};
		const held = new Promise<void>((resolve) => {
			reached = resolve;
		});
		let activeBlocks = 0;
		const src = `/voice-note.m4a?dispose-shared=${shared}`;
		const lease = shared
			? acquireSharedInput({
					src,
					credentials: undefined,
					requestInit: undefined,
					logLevel: 'error',
				})
			: null;
		let input: Input | null = null;
		const {getFormat, getPrimaryVideoTrack} = Input.prototype;
		const pause = async (value: Input) => {
			input = value;
			reached();
			await gate;
		};

		const spy =
			boundary === 'format'
				? vi
						.spyOn(Input.prototype, 'getFormat')
						.mockImplementationOnce(async function (this: Input) {
							await pause(this);
							return getFormat.call(this);
						})
				: vi
						.spyOn(Input.prototype, 'getPrimaryVideoTrack')
						.mockImplementationOnce(async function (this: Input) {
							await pause(this);
							return getPrimaryVideoTrack.call(this);
						});
		const player = makeAudioPlayer(null, null, 'audio', {
			canvas: null,
			onVideoFrameCallback: null,
			src,
			bufferState: {
				delayPlayback: () => {
					activeBlocks++;
					let unblocked = false;
					return {
						unblock: () => {
							if (!unblocked) {
								unblocked = true;
								activeBlocks--;
							}
						},
					};
				},
			},
		});
		const initialization = player.initialize(0, true, 1, null);
		let disposal: Promise<void> | null = null;
		try {
			await held;
			expect(activeBlocks).toBe(1);
			disposal = player.dispose();
			expect(activeBlocks).toBe(0);
			await Promise.resolve();
			expect(input!.disposed).toBe(!shared);
			release();
			expect((await initialization).type).toBe('disposed');
			await disposal;
			if (lease) {
				expect(await lease.input.getFormat()).not.toBeNull();
			}
		} finally {
			release();
			await initialization;
			await disposal;
			await player.dispose();
			lease?.release();
			spy.mockRestore();
		}
	},
);

test.each([
	{
		tagType: 'audio' as const,
		playbackRate: 1,
		durationInFrames: 6,
		loop: false,
		trimAfter: undefined,
	},
	{
		tagType: 'video' as const,
		playbackRate: 2,
		durationInFrames: 6,
		loop: false,
		trimAfter: undefined,
	},
	{
		tagType: 'audio' as const,
		playbackRate: 0.5,
		durationInFrames: 1,
		loop: false,
		trimAfter: undefined,
	},
	{
		tagType: 'audio' as const,
		playbackRate: 1,
		durationInFrames: 6,
		loop: false,
		trimAfter: 33,
	},
	{
		tagType: 'audio' as const,
		playbackRate: 1,
		durationInFrames: 6,
		loop: true,
		trimAfter: undefined,
	},
])(
	'bounds $tagType audio decoding at $playbackRate×, $durationInFrames frames, loop=$loop, trimAfter=$trimAfter',
	async (options) => {
		const shared = makeSharedAudioContext();
		const player = makeAudioPlayer(shared, null, options.tagType, {
			...options,
			canvas: null,
			onVideoFrameCallback: null,
			src:
				options.tagType === 'audio' ? '/voice-note.m4a' : '/bigbuckbunny.mp4',
			trimBefore: 30,
		});
		const buffers = vi.spyOn(AudioBufferSink.prototype, 'buffers');
		try {
			expect((await player.initialize(0, false, 1, null)).type).toBe('success');
			await vi.waitFor(() => expect(buffers).toHaveBeenCalled());
			const end = buffers.mock.calls[0][1]!;
			const sequenceEnd =
				1 + (options.durationInFrames / 30) * options.playbackRate;
			if (options.loop) {
				expect(end).toBeGreaterThan(sequenceEnd);
			} else {
				expect(end).toBeCloseTo(
					Math.min(sequenceEnd, (options.trimAfter ?? Infinity) / 30),
				);
			}

			await vi.waitFor(() => {
				const queued = player
					.audioIteratorManager!.getAudioBufferIterator()!
					.getQueuedPeriod();
				expect(queued?.until).toBeCloseTo(Math.min(sequenceEnd, end));
			});
		} finally {
			await player.dispose();
			await shared.audioContext.close();
			buffers.mockRestore();
		}
	},
);

test.each(['audio', 'video'] as const)(
	'reopens capped %s audio after extension, shrink and re-extension',
	async (tagType) => {
		const shared = makeSharedAudioContext();
		const player = makeAudioPlayer(shared, null, tagType, {
			canvas: null,
			onVideoFrameCallback: null,
			src: tagType === 'audio' ? '/voice-note.m4a' : '/bigbuckbunny.mp4',
			durationInFrames: 6,
		});
		try {
			expect((await player.initialize(0, false, 1, null)).type).toBe('success');
			await vi.waitFor(() =>
				expect(
					player
						.audioIteratorManager!.getAudioBufferIterator()!
						.getQueuedPeriod()?.until,
				).toBeCloseTo(0.2),
			);
			player.play();
			for (const duration of [15, 6, 15]) {
				await player.setSequenceDurationInFrames(duration, 0.1);
				await vi.waitFor(() => {
					const queued = player
						.audioIteratorManager!.getAudioBufferIterator()!
						.getQueuedPeriod();
					expect(queued?.from).toBeLessThanOrEqual(0.1);
					expect(queued?.until).toBeCloseTo(duration / 30);
				});
			}
		} finally {
			await player.dispose();
			await shared.audioContext.close();
		}
	},
);

test.each([
	{change: 'fps', trimAfter: 45, playbackRate: 1, loop: false, expected: 2},
	{change: 'trim', trimAfter: 30, playbackRate: 1, loop: false, expected: 2},
	{change: 'rate', trimAfter: 90, playbackRate: 2, loop: false, expected: 2},
	{change: 'loop', trimAfter: 45, playbackRate: 1, loop: true, expected: 0.5},
])(
	'startup seek uses the latest $change while metadata loads',
	async ({change, trimAfter, playbackRate, loop, expected}) => {
		const player = makeAudioPlayer(null, null, 'video', {
			src: '/bigbuckbunny.mp4',
			trimAfter,
			playbackRate,
			canvas: document.createElement('canvas'),
			onVideoFrameCallback: null,
		});
		try {
			const opening = player.initialize(0, true, 1, 0);
			player.updateInitialVideoTime(2, 1, false, {
				ramp: null,
				sequenceOffset: 0,
				sequenceDurationInFrames: 300,
				trimBefore: undefined,
				trimAfter: loop || change === 'fps' ? 45 : 90,
				playbackRate: 1,
				toneFrequency: 1,
				fps: change === 'fps' ? 15 : 30,
				globalPlaybackRate: 1,
				loop,
			});
			expect((await opening).type).toBe('success');
			expect(player.videoIteratorManager!.getPlainFrameTime(null)).toBeCloseTo(
				expected,
				1,
			);
		} finally {
			await player.dispose();
		}
	},
);

test('uses the latest playback mapping when seeking before metadata loads', async () => {
	const player = makeAudioPlayer(null, null, 'video', {
		src: '/bigbuckbunny.mp4',
		trimAfter: 90,
		playbackRate: 2,
		canvas: document.createElement('canvas'),
		onVideoFrameCallback: null,
	});
	try {
		const opening = player.initialize(0, true, 1, 0);
		player.updateInitialVideoTime(4, 1, false, {
			sequenceOffset: 0,
			sequenceDurationInFrames: 300,
			trimBefore: undefined,
			trimAfter: 90,
			playbackRate: 1,
			toneFrequency: 1,
			fps: 30,
			globalPlaybackRate: 1,
			loop: false,
			ramp: {
				fps: 30,
				origin: 0,
				timelineOrigin: 0,
				pitchedAudioRange: null,
				firstVisible: 0,
				durationInFrames: 300,
				positionAt: (frame) =>
					Internals.getPlaybackState({
						frame,
						startsAt: 0,
						playbackRate: () => 0.5,
						behavior: 'repeat',
						loopDuration: null,
					}),
				pitchAt: () => 1,
				getWindows: () => [],
				requiresAudioWindows: true,
				dynamicPitch: false,
				dynamic: true,
				needsDuration: false,
			},
		});
		expect((await opening).type).toBe('success');
		expect(player.videoIteratorManager!.getPlainFrameTime(null)).toBeCloseTo(
			2,
			1,
		);
	} finally {
		await player.dispose();
	}
});

test('startup seek after the first read remains a discontinuity until applied', async () => {
	const player = makeAudioPlayer(null, null, 'video');
	try {
		expect((await player.initialize(0, true, 1, 0)).type).toBe('success');
		const manager = player.videoIteratorManager!;
		const seek = vi.spyOn(manager, 'seek');
		// The first read has finished but React has not committed the ready state.
		player.updateInitialVideoTime(2, 1, true, {
			ramp: null,
			sequenceOffset: 0,
			sequenceDurationInFrames: 300,
			trimBefore: undefined,
			playbackRate: 1,
			toneFrequency: 1,
			fps: 30,
			globalPlaybackRate: 1,
			loop: false,
			trimAfter: undefined,
		});
		player.updateInitialVideoTime(2 + 1 / 30, 1, true, {
			ramp: null,
			sequenceOffset: 0,
			sequenceDurationInFrames: 300,
			trimBefore: undefined,
			playbackRate: 1,
			toneFrequency: 1,
			fps: 30,
			globalPlaybackRate: 1,
			loop: false,
			trimAfter: undefined,
		});
		await player.seekTo(2 + 1 / 30, {revision: 1, playing: true});
		expect(seek.mock.calls[0][0].continuousPlayback).toBe(false);
		await player.seekTo(2 + 2 / 30, {revision: 1, playing: true});
		expect(seek.mock.calls[1][0].continuousPlayback).toBe(true);
	} finally {
		await player.dispose();
	}
});

test.each([
	{playbackRate: 2, globalPlaybackRate: 1},
	{playbackRate: 1, globalPlaybackRate: 2},
])(
	'startup seek updates pitch before the first audio iterator starts with %o',
	async ({playbackRate, globalPlaybackRate}) => {
		const context = makeSharedAudioContext();
		const player = makeAudioPlayer(context, null, 'video', {
			src: '/bigbuckbunny.mp4',
			playbackRate,
			globalPlaybackRate,
			pauseWhenBuffering: false,
			canvas: null,
			onVideoFrameCallback: null,
		});
		let pitch = 0.5;
		const startAudioIterator = vi.fn(
			({
				playbackRate: rate,
				getTargetTime,
			}: {
				playbackRate: number;
				getTargetTime: (timestamp: number, now: number) => number | null;
			}) =>
				Promise.resolve({
					playbackRate: rate,
					pitch,
					delay: getTargetTime(2, 3),
					end: (
						player as unknown as {getSequenceEndTimestamp: () => number}
					).getSequenceEndTimestamp(),
				}),
		);
		// Hold the audio setup boundary so the iterator reflects the original rate.
		const setup = vi
			.spyOn(
				player as unknown as {initializeAudio: () => Promise<null>},
				'initializeAudio',
			)
			.mockImplementation(() => {
				player.audioIteratorManager = {
					setToneFrequency: (next: number) => {
						pitch = next;
					},
					startAudioIterator,
				} as never;
				return Promise.resolve(null);
			});
		try {
			player.play();
			const opening = player.initialize(0, false, 1, 0);
			player.updateInitialVideoTime(2, 1, true, {
				ramp: null,
				sequenceOffset: 1,
				sequenceDurationInFrames: 75,
				trimBefore: undefined,
				trimAfter: 90,
				playbackRate: 1,
				toneFrequency: 1,
				fps: 30,
				globalPlaybackRate: 1,
				loop: false,
			});
			expect((await opening).type).toBe('success');
			expect(startAudioIterator).toHaveBeenCalledOnce();
			expect(await startAudioIterator.mock.results[0].value).toEqual({
				playbackRate: 1,
				pitch: 1,
				// At 3s on the timeline, the sequence is 2s in and ends at 75 / 30.
				delay: 0,
				end: 2.5,
			});
		} finally {
			setup.mockRestore();
			player.audioIteratorManager = null;
			await player.dispose();
			await context.audioContext.close();
		}
	},
);

test.each([false, true])(
	'retains the pending first sample across a new seek revision at the same time (playing=%s)',
	async (playing) => {
		const player = makeAudioPlayer(null, null, 'video', {
			src: '/millisecond-keyframe.webm',
			canvas: null,
			onVideoFrameCallback: null,
		});
		let release!: () => void;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		let started!: () => void;
		const reading = new Promise<void>((resolve) => {
			started = resolve;
		});
		const {samples} = VideoSampleSink.prototype;
		const read = vi.spyOn(VideoSampleSink.prototype, 'samples');
		try {
			expect((await player.initialize(0, false, 1, 0)).type).toBe('success');
			read.mockClear();
			read.mockImplementationOnce(function (this: VideoSampleSink, ...args) {
				const iterator = samples.apply(this, args);
				const next = iterator.next.bind(iterator);
				iterator.next = async (...nextArgs) => {
					const result = await next(...nextArgs);
					started();
					await gate;
					return result;
				};

				return iterator;
			});
			// Cross a keyframe so the seek must open a fresh iterator.
			const first = player.seekTo(2.2, {revision: 1, playing: false});
			await reading;
			if (playing) player.play();
			const second = player.seekTo(2.2, {revision: 2, playing});
			// Keep the read pending beyond the paused scrub cancellation window.
			await new Promise((resolve) => setTimeout(resolve, 160));
			release();
			await Promise.all([first, second]);
			expect(read).toHaveBeenCalledTimes(1);
			const frame =
				player.videoIteratorManager!.getVideoFrameIterator()!.initialFrame!;
			expect(frame.timestamp).toBeLessThanOrEqual(2.2);
			expect(frame.timestamp + frame.duration).toBeGreaterThan(2.2);
		} finally {
			release();
			read.mockRestore();
			await player.dispose();
		}
	},
);
