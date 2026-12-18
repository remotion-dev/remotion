import {assert, expect, test} from 'vitest';
import {
	getMaxVideoCacheSize,
	globalMediaCache,
	keyframeManager,
	makeMediaCache,
} from '../caches';
import {applyVolume} from '../convert-audiodata/apply-volume';
import {extractFrameAndAudio} from '../extract-frame-and-audio';

test('Should be able to extract a frame', async () => {
	keyframeManager.clearAll('info');

	const result = await extractFrameAndAudio({
		sampleRate: 48000,
		src: '/bigbuckbunny.mp4',
		timeInSeconds: 1,
		durationInSeconds: 1 / 30,
		playbackRate: 1,
		logLevel: 'info',
		includeAudio: true,
		includeVideo: true,
		allowVideoFrame: true,
		loop: false,
		audioStreamIndex: 0,
		trimAfter: undefined,
		trimBefore: undefined,
		fps: 30,
		maxCacheSize: getMaxVideoCacheSize('info'),
		credentials: undefined,
		requestInit: undefined,
		mediaCache: globalMediaCache,
	});

	if (result.type === 'cannot-decode') {
		throw new Error('Cannot decode');
	}

	if (result.type === 'cannot-decode-prores') {
		throw new Error('Cannot decode ProRes');
	}

	if (result.type === 'network-error') {
		throw new Error('Network error');
	}

	if (result.type === 'unknown-container-format') {
		throw new Error('Unknown container format');
	}

	if (result.type === 'cannot-decode-alpha') {
		throw new Error('Cannot decode alpha');
	}

	const {audio, frame} = result;
	assert(audio);
	assert(frame instanceof VideoFrame);

	// duration = 1 / 30
	// channels = 2
	// bits = 16
	// sampleRate = 48000
	// 1 / 30 * 2 * 2 * 48000 = 6400
	expect(audio.data.byteLength).toBe(6400);

	const cacheStats = keyframeManager.getCacheStats();
	expect(cacheStats.count).toBe(1);
	frame.close();
});

test('Should be able to extract the last frame', async () => {
	keyframeManager.clearAll('info');

	const result = await extractFrameAndAudio({
		sampleRate: 48000,
		src: '/bigbuckbunny.mp4',
		timeInSeconds: 1_000_000,
		durationInSeconds: 1 / 30,
		playbackRate: 1,
		logLevel: 'info',
		includeAudio: true,
		includeVideo: true,
		allowVideoFrame: false,
		loop: false,
		audioStreamIndex: 0,
		trimAfter: undefined,
		trimBefore: undefined,
		fps: 30,
		maxCacheSize: getMaxVideoCacheSize('info'),
		credentials: undefined,
		requestInit: undefined,
		mediaCache: globalMediaCache,
	});

	if (result.type === 'cannot-decode') {
		throw new Error('Cannot decode');
	}

	if (result.type === 'cannot-decode-prores') {
		throw new Error('Cannot decode ProRes');
	}

	if (result.type === 'network-error') {
		throw new Error('Network error');
	}

	if (result.type === 'unknown-container-format') {
		throw new Error('Unknown container format');
	}

	if (result.type === 'cannot-decode-alpha') {
		throw new Error('Cannot decode alpha');
	}

	const {audio, frame} = result;

	assert(frame);
	assert(!audio);

	const cacheStats = keyframeManager.getCacheStats();
	expect(cacheStats.count).toBe(1);
	frame.close();
});

test('Should manage the cache', async (t) => {
	if (t.task.file.projectName === 'webkit') {
		t.skip();
		return;
	}

	const mediaCache = makeMediaCache(false);
	t.onTestFinished(() => mediaCache.dispose('info'));
	const maxCacheSize = 32 * 1024 * 1024;

	for (let i = 0; i < 50; i++) {
		const result = await extractFrameAndAudio({
			sampleRate: 48000,
			src: `/bigbuckbunny.mp4?i=${i}`,
			timeInSeconds: 1,
			durationInSeconds: 1 / 30,
			playbackRate: 1,
			logLevel: 'info',
			includeAudio: true,
			includeVideo: true,
			allowVideoFrame: false,
			loop: false,
			audioStreamIndex: 0,
			trimAfter: undefined,
			trimBefore: undefined,
			fps: 30,
			maxCacheSize,
			credentials: undefined,
			requestInit: undefined,
			mediaCache,
		});
		assert(result.type === 'success' && result.frame && result.audio);
		result.frame.close();
		expect(mediaCache.getTotalCacheStats().totalSize).toBeLessThanOrEqual(
			maxCacheSize,
		);
	}

	const videoStats = mediaCache.keyframeManager.getCacheStats();
	const audioStats = mediaCache.audioManager.getCacheStats();
	expect(mediaCache.getTotalCacheStats().totalSize).toBeGreaterThan(
		videoStats.totalSize + audioStats.totalSize,
	);
	const firstClip = '/bigbuckbunny.mp4?i=0';
	const lastClip = '/bigbuckbunny.mp4?i=49';
	for (const manager of [mediaCache.keyframeManager, mediaCache.audioManager]) {
		expect(manager.hasSource(firstClip)).toBe(false);
		expect(manager.hasSource(lastClip)).toBe(true);
	}

	expect(videoStats.count).toBeLessThan(50);
	const bytesPerFrame =
		t.task.file.projectName === 'firefox' ? 3686400 : 1382400;
	expect(videoStats.totalSize).toBe(videoStats.count * bytesPerFrame);
});

test('Should be apply volume correctly', async () => {
	keyframeManager.clearAll('info');

	const result = await extractFrameAndAudio({
		sampleRate: 48000,
		src: '/bigbuckbunny.mp4',
		timeInSeconds: 1,
		durationInSeconds: 1 / 30,
		playbackRate: 1,
		logLevel: 'info',
		includeAudio: true,
		includeVideo: false,
		allowVideoFrame: false,
		loop: false,
		audioStreamIndex: 0,
		trimAfter: undefined,
		trimBefore: undefined,
		fps: 30,
		maxCacheSize: getMaxVideoCacheSize('info'),
		credentials: undefined,
		requestInit: undefined,
		mediaCache: globalMediaCache,
	});

	if (result.type === 'cannot-decode') {
		throw new Error('Cannot decode');
	}

	if (result.type === 'cannot-decode-prores') {
		throw new Error('Cannot decode ProRes');
	}

	if (result.type === 'network-error') {
		throw new Error('Network error');
	}

	if (result.type === 'unknown-container-format') {
		throw new Error('Unknown container format');
	}

	if (result.type === 'cannot-decode-alpha') {
		throw new Error('Cannot decode alpha');
	}

	const {audio: audioAtFullVolume, frame} = result;

	const totalAudioAtFullVolume = audioAtFullVolume?.data.reduce((acc, curr) => {
		const unrounded = curr * 0.5;
		const rounded = curr > 0 ? Math.floor(unrounded) : Math.ceil(unrounded);
		return acc + rounded;
	}, 0);
	applyVolume(audioAtFullVolume!.data, 0.5);

	assert(!frame);

	const totalAudioAtHalfVolume = audioAtFullVolume?.data.reduce(
		(acc, curr) => acc + curr,
		0,
	);
	assert(totalAudioAtFullVolume);
	expect(totalAudioAtHalfVolume).toBe(totalAudioAtFullVolume);
});

test('Should be able to loop', async () => {
	keyframeManager.clearAll('info');

	const result = await extractFrameAndAudio({
		sampleRate: 48000,
		src: `/bigbuckbunny.mp4`,
		timeInSeconds: 10000001,
		durationInSeconds: 1 / 30,
		logLevel: 'info',
		playbackRate: 1,
		includeAudio: true,
		includeVideo: true,
		allowVideoFrame: false,
		loop: true,
		audioStreamIndex: 0,
		trimAfter: undefined,
		trimBefore: undefined,
		fps: 30,
		maxCacheSize: getMaxVideoCacheSize('info'),
		credentials: undefined,
		requestInit: undefined,
		mediaCache: globalMediaCache,
	});

	if (result.type === 'cannot-decode') {
		throw new Error('Cannot decode');
	}

	if (result.type === 'cannot-decode-prores') {
		throw new Error('Cannot decode ProRes');
	}

	if (result.type === 'network-error') {
		throw new Error('Network error');
	}

	if (result.type === 'unknown-container-format') {
		throw new Error('Unknown container format');
	}

	if (result.type === 'cannot-decode-alpha') {
		throw new Error('Cannot decode alpha');
	}

	const {frame} = result;

	assert(frame);
	frame.close();
});
