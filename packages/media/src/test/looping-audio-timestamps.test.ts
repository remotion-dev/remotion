import type {AudioBufferSink, WrappedAudioBuffer} from 'mediabunny';
import {expect, test} from 'vitest';
import {makeAudioIterator} from '../audio/audio-preview-iterator';
import {
	makeIteratorWithPriming,
	makeLoopingIterator,
} from '../make-iterator-with-priming';

const CHUNK_DURATION = 1;

// Yields 1-second chunks like a real AudioBufferSink, including the chunk
// that straddles the requested start time.
const makeMockAudioSink = (mediaDurationInSeconds: number) => {
	return {
		async *buffers(start: number, end: number) {
			const firstChunk = Math.max(0, Math.floor(start));
			const lastChunk = Math.min(mediaDurationInSeconds, end);
			for (let i = firstChunk; i < lastChunk; i += CHUNK_DURATION) {
				yield {
					timestamp: i,
					duration: CHUNK_DURATION,
					buffer: null,
				} as unknown as WrappedAudioBuffer;
			}
		},
	} as unknown as AudioBufferSink;
};

const collect = async (
	iterator: AsyncGenerator<
		{buffer: WrappedAudioBuffer; timelineTimestamp: number},
		void,
		unknown
	>,
	count: number,
) => {
	const chunks: {timestamp: number; rawTimestamp: number}[] = [];
	for await (const chunk of iterator) {
		chunks.push({
			timestamp: chunk.timelineTimestamp,
			rawTimestamp: chunk.buffer.timestamp,
		});
		if (chunks.length >= count) {
			break;
		}
	}

	return chunks;
};

// https://github.com/remotion-dev/remotion/issues/8922
test('looped audio timestamps must continue monotonically across loop iterations', async () => {
	const iterator = makeLoopingIterator({
		signal: new AbortController().signal,
		audioSink: makeMockAudioSink(10),
		seekTimeInSeconds: 0,
		segmentEndInSeconds: 10,
		loopStartInSeconds: 0,
		maximumContinuousTimestamp: 100,
	});

	const chunks = await collect(iterator, 30);

	expect(chunks.map((c) => c.timestamp)).toEqual(
		new Array(30).fill(0).map((_, i) => i),
	);
	expect(chunks.map((c) => c.rawTimestamp)).toEqual(
		new Array(30).fill(0).map((_, i) => i % 10),
	);
});

test('seeking into the middle of a loop must replay the full segment on later iterations', async () => {
	const iterator = makeLoopingIterator({
		signal: new AbortController().signal,
		audioSink: makeMockAudioSink(10),
		seekTimeInSeconds: 4,
		segmentEndInSeconds: 10,
		loopStartInSeconds: 0,
		maximumContinuousTimestamp: 100,
	});

	const chunks = await collect(iterator, 26);

	expect(chunks.slice(0, 6).map((c) => c.rawTimestamp)).toEqual([
		4, 5, 6, 7, 8, 9,
	]);
	expect(chunks.slice(6, 16).map((c) => c.rawTimestamp)).toEqual([
		0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
	]);
	expect(chunks.slice(16, 26).map((c) => c.rawTimestamp)).toEqual([
		0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
	]);
	expect(chunks.map((c) => c.timestamp)).toEqual(
		new Array(26).fill(0).map((_, i) => 4 + i),
	);
});

// https://github.com/remotion-dev/remotion/issues/10655
test('seeking into a silent audio tail must preserve the silence before looping', async () => {
	const iterator = makeLoopingIterator({
		signal: new AbortController().signal,
		audioSink: makeMockAudioSink(7),
		seekTimeInSeconds: 8,
		segmentEndInSeconds: 10,
		loopStartInSeconds: 0,
		maximumContinuousTimestamp: 22,
	});

	const chunks = await collect(iterator, 1000);

	expect(chunks.map((c) => c.rawTimestamp)).toEqual([
		0, 1, 2, 3, 4, 5, 6, 0, 1,
	]);
	expect(chunks.map((c) => c.timestamp)).toEqual([
		10, 11, 12, 13, 14, 15, 16, 20, 21,
	]);
});

test('a full loop pass without audio buffers must stop the iterator', async () => {
	const iterator = makeLoopingIterator({
		signal: new AbortController().signal,
		audioSink: makeMockAudioSink(0),
		seekTimeInSeconds: 8,
		segmentEndInSeconds: 10,
		loopStartInSeconds: 0,
		maximumContinuousTimestamp: 100,
	});

	expect(await collect(iterator, 1000)).toEqual([]);
});

test('looped audio with trimBefore must replay the trimmed segment', async () => {
	const iterator = makeLoopingIterator({
		signal: new AbortController().signal,
		audioSink: makeMockAudioSink(10),
		seekTimeInSeconds: 5,
		segmentEndInSeconds: 10,
		loopStartInSeconds: 3,
		maximumContinuousTimestamp: 100,
	});

	const chunks = await collect(iterator, 19);

	expect(chunks.map((c) => c.rawTimestamp)).toEqual([
		5, 6, 7, 8, 9, 3, 4, 5, 6, 7, 8, 9, 3, 4, 5, 6, 7, 8, 9,
	]);
	expect(chunks.map((c) => c.timestamp)).toEqual(
		new Array(19).fill(0).map((_, i) => 5 + i),
	);
});

test('looping iterator must stop at the manager-provided continuous timestamp', async () => {
	const iterator = makeLoopingIterator({
		signal: new AbortController().signal,
		audioSink: makeMockAudioSink(10),
		seekTimeInSeconds: 4,
		segmentEndInSeconds: 10,
		loopStartInSeconds: 0,
		// Equivalent to a 3-second sequence at playbackRate=2, calculated by
		// audioIteratorManager rather than by the source generator.
		maximumContinuousTimestamp: 10,
	});

	const chunks = await collect(iterator, 1000);
	expect(chunks.map((chunk) => chunk.timestamp)).toEqual([4, 5, 6, 7, 8, 9]);
});

test('one-pass iterator does not wrap', async () => {
	const iterator = makeIteratorWithPriming({
		signal: new AbortController().signal,
		audioSink: makeMockAudioSink(10),
		timeToSeek: 8,
		maximumTimestamp: 10,
	});

	const chunks = await collect(iterator, 1000);
	expect(chunks.map((chunk) => chunk.rawTimestamp)).toEqual([8, 9]);
});

test('late playback advances the trimmed source and skips expired samples', async () => {
	const context = new OfflineAudioContext(1, 1200, 48000);
	const gainNode = context.createGain();
	gainNode.connect(context.destination);
	const buffer = context.createBuffer(1, 2400, 48000);
	for (let i = 0; i < buffer.length; i++)
		buffer.getChannelData(0)[i] = i / 48000;
	const iterator = makeAudioIterator({
		controller: new AbortController(),
		iterator: makeIteratorWithPriming({
			signal: new AbortController().signal,
			audioSink: makeMockAudioSink(0),
			timeToSeek: 0,
			maximumTimestamp: 0,
		}),
		gainNode,
		playbackRate: 2,
		startFromSecond: 3,
		getStartTimeInAudioContext: () => -0.004,
		subscribeToAudioPlayback: (listener) => {
			listener(true);
			return () => {};
		},
		onError: (error) => {
			throw error;
		},
	});
	try {
		await iterator.scheduleAudio({
			buffer,
			timestamp: 3,
			sourceOffsetInSeconds: 0.013,
			window: null,
			sourceDurationInSeconds: 0.002,
		});
		await iterator.scheduleAudio({
			buffer,
			timestamp: 3.002,
			sourceOffsetInSeconds: 0.015,
			window: null,
			sourceDurationInSeconds: 0.028,
		});
		await iterator.waitForQueuedAudio();
		const output = (await context.startRendering()).getChannelData(0);
		expect(output[0]).toBeCloseTo(0.021, 6);
		expect(output[527]).toBeCloseTo(0.021 + (527 * 2) / 48000, 6);
		expect(output[528]).toBe(0);
	} finally {
		iterator.destroy();
	}
});

test('boundary buffers are represented as source slices on every pass', async () => {
	const crossingBufferSink = {
		async *buffers(_start: number, _end: number) {
			yield {
				timestamp: 2.987,
				duration: 0.021,
				buffer: null,
			} as unknown as WrappedAudioBuffer;
			yield {
				timestamp: 3.008,
				duration: 0.021,
				buffer: null,
			} as unknown as WrappedAudioBuffer;
		},
	} as unknown as AudioBufferSink;

	const iterator = makeLoopingIterator({
		signal: new AbortController().signal,
		audioSink: crossingBufferSink,
		seekTimeInSeconds: 3,
		loopStartInSeconds: 3,
		segmentEndInSeconds: 3.02,
		maximumContinuousTimestamp: 3.04,
	});

	const first = await iterator.next();
	const second = await iterator.next();
	const third = await iterator.next();

	expect(first.value?.timelineTimestamp).toBe(3);
	expect(first.value?.sourceOffsetInSeconds).toBeCloseTo(0.013);
	expect(first.value?.sourceDurationInSeconds).toBeCloseTo(0.008);
	expect(second.value?.timelineTimestamp).toBeCloseTo(3.008);
	expect(second.value?.sourceOffsetInSeconds).toBe(0);
	expect(second.value?.sourceDurationInSeconds).toBeCloseTo(0.012);
	expect(third.value?.timelineTimestamp).toBeCloseTo(3.02);
	expect(third.value?.sourceOffsetInSeconds).toBeCloseTo(0.013);
	expect(third.value?.sourceDurationInSeconds).toBeCloseTo(0.008);
});
