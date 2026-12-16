import {assert, expect, test} from 'vitest';
import {extractAudio} from '../audio-extraction/extract-audio';
import {getMaxVideoCacheSize, globalMediaCache} from '../caches';
import {resampleAudioData} from '../convert-audiodata/resample-audiodata';

const FPS = 30;
const SOURCE_SAMPLE_RATE = 44100;
const TARGET_SAMPLE_RATE = 48000;
const NUMBER_OF_CHANNELS = 2;
const TRIM_BEFORE = 4;

test('resamples Mediabunny AudioSamples as one continuous frame', async () => {
	const src = new URL('../../../remotion-media/ding.wav', import.meta.url).href;
	const wav = await fetch(src).then((response) => response.arrayBuffer());
	const view = new DataView(wav);
	let dataOffset = 12;
	while (view.getUint32(dataOffset, false) !== 0x64617461) {
		dataOffset += 8 + view.getUint32(dataOffset + 4, true);
	}

	const source = new Int16Array(wav, dataOffset + 8);
	const extracted = await extractAudio({
		sampleRate: 48000,
		audioStreamIndex: 0,
		sourceTimeInSeconds: 0,
		durationInSeconds: 1 / FPS,
		playbackRate: 1,
		fps: FPS,
		logLevel: 'info',
		loop: false,
		src,
		trimBefore: TRIM_BEFORE,
		trimAfter: undefined,
		maxCacheSize: getMaxVideoCacheSize('info'),
		credentials: undefined,
		mediaCache: globalMediaCache,
	});

	assert(extracted && typeof extracted === 'object');
	assert(extracted.data);

	const targetFrames = TARGET_SAMPLE_RATE / FPS;
	const expected = new Int16Array(targetFrames * NUMBER_OF_CHANNELS);
	resampleAudioData({
		srcNumberOfChannels: NUMBER_OF_CHANNELS,
		sourceChannels: source.subarray(
			((TRIM_BEFORE * SOURCE_SAMPLE_RATE) / FPS) * NUMBER_OF_CHANNELS,
		),
		destination: expected,
		targetFrames,
		chunkSize: SOURCE_SAMPLE_RATE / TARGET_SAMPLE_RATE,
	});

	expect(extracted.data.data.length).toBe(expected.length);
	let maximumError = 0;
	for (let i = 0; i < expected.length; i++) {
		maximumError = Math.max(
			maximumError,
			Math.abs(extracted.data.data[i] - expected[i]),
		);
	}

	expect(maximumError).toBeLessThanOrEqual(2);
});

test('pads the final silent tail of a looped audio frame', async () => {
	const src = new URL('../../../remotion-media/ding.wav', import.meta.url).href;
	const extracted = await extractAudio({
		sampleRate: TARGET_SAMPLE_RATE,
		audioStreamIndex: 0,
		// Source frame 40 at 46x crosses the loop at frame 43. The WAV ends at
		// frame 42, leaving silence at the end of both loop passes.
		sourceTimeInSeconds: (42 * 46) / FPS,
		durationInSeconds: 1 / FPS,
		playbackRate: 46,
		fps: FPS,
		logLevel: 'info',
		loop: true,
		src,
		trimBefore: 0,
		trimAfter: 43,
		maxCacheSize: getMaxVideoCacheSize('info'),
		credentials: undefined,
		mediaCache: globalMediaCache,
	});

	assert(typeof extracted === 'object' && extracted.data);
	expect(extracted.data.numberOfFrames).toBe(TARGET_SAMPLE_RATE / FPS);
	expect(extracted.data.data.some((sample) => sample !== 0)).toBe(true);
	expect(Array.from(extracted.data.data.slice(-20))).toEqual(
		new Array(20).fill(0),
	);
});

test('downmixes 5.1 audio without overflowing and excludes the LFE channel', () => {
	const sourceChannels = new Int16Array([
		32767, 32767, 32767, -32768, 32767, 32767, 0, 0, 0, 32767, 32767, -32768,
	]);
	const destination = new Int16Array(4);

	resampleAudioData({
		srcNumberOfChannels: 6,
		sourceChannels,
		destination,
		targetFrames: 2,
		chunkSize: 1,
	});

	expect(Array.from(destination)).toEqual([32767, 32767, 9597, -9597]);
});
