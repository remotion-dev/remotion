import type {CDPSession} from '@vitest/browser-playwright';
import {expect, test, vi} from 'vitest';
import {cdp} from 'vitest/browser';
import {
	makeAudioIterator,
	type PreparedAudioChunk,
} from '../audio/audio-preview-iterator';
import type {AudioBufferSlice} from '../make-iterator-with-priming';

async function* makeEmptySource(): AsyncGenerator<
	AudioBufferSlice,
	void,
	unknown
> {}

const makeChunk = (
	context: OfflineAudioContext,
	timestamp: number,
	duration: number,
): PreparedAudioChunk => ({
	buffer: context.createBuffer(
		1,
		duration * context.sampleRate,
		context.sampleRate,
	),
	timestamp,
	sourceOffsetInSeconds: 0,
	window: null,
	sourceDurationInSeconds: duration,
});

const setup = (context: OfflineAudioContext) => {
	const gainNode = context.createGain();
	gainNode.connect(context.destination);
	const listeners = new Set<(playing: boolean) => void>();
	const options = {
		controller: new AbortController(),
		startFromSecond: 0,
		iterator: makeEmptySource(),
		gainNode,
		playbackRate: 1,
		getStartTimeInAudioContext: () => 0,
		subscribeToAudioPlayback: (listener: (playing: boolean) => void) => {
			listeners.add(listener);
			listener(true);
			return () => listeners.delete(listener);
		},
		onError: (error: Error) => {
			throw error;
		},
	};

	return {options, listeners};
};

test('destroy silences active and pending audio after an audio anchor change', async () => {
	const context = new OfflineAudioContext(1, 9600, 48000);
	const {options, listeners} = setup(context);
	const iterator = makeAudioIterator(options);
	for (const timestamp of [0, 0.1]) {
		const chunk = makeChunk(context, timestamp, 0.1);
		chunk.buffer.getChannelData(0).fill(0.25);
		await iterator.scheduleAudio(chunk);
	}

	const suspended = context.suspend(0.05);
	await iterator.waitForQueuedAudio();
	const render = context.startRendering();
	await suspended;
	iterator.destroy();
	expect(listeners.size).toBe(0);
	expect(iterator.getQueuedPeriod()).toBeNull();
	await context.resume();
	const audio = (await render).getChannelData(0);
	expect(audio[1200]).toBe(0.25);
	expect(audio.subarray(3000).every((sample) => sample === 0)).toBe(true);
});

test('ended audio buffers are collectible while the iterator keeps its scheduling history', async () => {
	const prepare = async () => {
		const context = new OfflineAudioContext(2, 64 * 48000, 48000);
		const buffers: WeakRef<AudioBuffer>[] = [];
		const {options} = setup(context);
		const iterator = makeAudioIterator(options);
		for (let i = 0; i < 64; i++) {
			const buffer = context.createBuffer(2, 48000, 48000);
			buffer.getChannelData(0).fill((i + 1) / 128);
			buffer.getChannelData(1).fill((i + 1) / 128);
			buffers.push(new WeakRef(buffer));
			await iterator.scheduleAudio({
				buffer,
				timestamp: i,
				sourceOffsetInSeconds: 0,
				window: null,
				sourceDurationInSeconds: 1,
			});
		}

		await iterator.getNextFn();
		await iterator.waitForQueuedAudio();
		const rendered = await context.startRendering();
		expect(rendered.getChannelData(1).at(-1)).toBe(0.5);
		await vi.waitFor(() => expect(iterator.rescheduleAudio(63)).toBe(false));
		return {iterator, buffers};
	};

	const result = await prepare();
	try {
		const session = cdp() as CDPSession;
		await session.send('HeapProfiler.collectGarbage');
		await session.send('HeapProfiler.collectGarbage');
		expect(result.buffers.filter((ref) => ref.deref())).toHaveLength(0);
		expect(result.iterator.isDestroyed()).toBe(false);
		expect(result.iterator.getQueuedPeriod()).toEqual({from: 0, until: 64});
	} finally {
		result.iterator.destroy();
	}
});

test('destroy detaches the playback listener even when a stream never starts', async () => {
	const prepare = async () => {
		const context = new OfflineAudioContext(1, 4800, 48000);
		const {options, listeners} = setup(context);
		const iterator = makeAudioIterator(options);
		await iterator.scheduleAudio(makeChunk(context, 0, 0.1));
		expect(listeners.size).toBe(1);
		iterator.destroy();
		return {context, listeners, source: new WeakRef(options.iterator)};
	};

	const result = await prepare();
	const session = cdp() as CDPSession;
	await session.send('HeapProfiler.collectGarbage');
	await session.send('HeapProfiler.collectGarbage');
	expect(result.source.deref()).toBeUndefined();
	expect(result.listeners.size).toBe(0);
	expect(result.context.state).toBe('suspended');
});

test('re-anchoring preserves audio samples and offsets without double playback', async () => {
	const context = new OfflineAudioContext(1, 48000, 48000);
	const buffer = context.createBuffer(1, 48000, 48000);
	const samples = buffer.getChannelData(0);
	for (let i = 0; i < samples.length; i++) samples[i] = i / 48000;
	let targetTime = 0.1;
	const {options} = setup(context);
	const iterator = makeAudioIterator({
		...options,
		startFromSecond: 0.5,
		getStartTimeInAudioContext: () => targetTime,
	});

	try {
		await iterator.scheduleAudio({
			buffer,
			timestamp: 0.5,
			sourceOffsetInSeconds: 0.2,
			window: null,
			sourceDurationInSeconds: 0.1,
		});
		targetTime = 0.3;
		for (let i = 0; i < 5; i++)
			expect(iterator.rescheduleAudio(0.5)).toBe(true);
		await iterator.waitForQueuedAudio();
		const output = (await context.startRendering()).getChannelData(0);
		expect(output[7200]).toBe(0);
		expect(output[15360]).toBeCloseTo(0.22, 4);
		expect(output[21600]).toBe(0);
		await vi.waitFor(() => expect(iterator.rescheduleAudio(0.5)).toBe(false));
	} finally {
		iterator.destroy();
	}
});

test('re-anchoring keeps a pending read and disposal returns its generator', async () => {
	let release = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	let returned = 0;
	const context = new OfflineAudioContext(1, 4800, 48000);
	async function* source(): AsyncGenerator<AudioBufferSlice, void, unknown> {
		try {
			await gate;
			yield {
				buffer: {
					buffer: context.createBuffer(1, 4800, 48000),
					timestamp: 0,
					duration: 0.1,
				},
				timelineTimestamp: 0,
				sourceOffsetInSeconds: 0,
				window: null,
				sourceDurationInSeconds: 0.1,
			};
		} finally {
			returned++;
		}
	}

	const {options, listeners} = setup(context);
	const iterator = makeAudioIterator({...options, iterator: source()});

	try {
		const read = iterator.getNextFn();
		expect(iterator.rescheduleAudio(-1)).toBe(false);
		expect(iterator.rescheduleAudio(1)).toBe(false);
		expect(iterator.rescheduleAudio(0)).toBe(true);
		await iterator.scheduleAudio(makeChunk(context, 0, 0.1));
		expect(iterator.rescheduleAudio(0)).toBe(true);
		expect(returned).toBe(0);
		expect(listeners.size).toBe(1);
		iterator.destroy();
		expect(listeners.size).toBe(0);
		release();
		await read;
		await vi.waitFor(() => expect(returned).toBe(1));
		expect(iterator.rescheduleAudio(0)).toBe(false);
	} finally {
		release();
		iterator.destroy();
	}
});
