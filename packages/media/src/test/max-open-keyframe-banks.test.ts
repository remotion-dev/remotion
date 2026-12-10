import {VideoSample, type VideoSampleSink} from 'mediabunny';
import {expect, test} from 'vitest';
import {makeMediaCache} from '../caches';

const makeSample = (timestamp: number) => {
	return new VideoSample(new Uint8Array(4), {
		format: 'RGBA',
		codedWidth: 1,
		codedHeight: 1,
		timestamp,
		duration: 1 / 30,
	});
};

test('caps open keyframe banks and awaits iterator close before opening the next bank', async () => {
	const cache = makeMediaCache();
	let liveIterators = 0;
	let maxLiveIterators = 0;
	let closedCount = 0;

	const makeSink = (id: number): VideoSampleSink => ({
		getSample() {
			return Promise.reject(new Error('Not implemented'));
		},
		async *samples() {
			liveIterators++;
			if (liveIterators > maxLiveIterators) {
				maxLiveIterators = liveIterators;
			}

			try {
				yield makeSample(0);
				yield makeSample(1 / 30);
			} finally {
				// Delay the first eviction to prove the next bank waits for close
				// before opening a new decoder iterator.
				if (id === 0) {
					await new Promise((resolve) => setTimeout(resolve, 25));
				}

				liveIterators--;
				closedCount++;
			}
		},
		async *samplesAtTimestamps() {
			yield* [];
		},
	});

	const sinks = Array.from({length: 30}, (_, i) => makeSink(i));

	try {
		for (let i = 0; i < 30; i++) {
			await cache.keyframeManager.requestKeyframeBank({
				timestamp: 0,
				videoSampleSink: sinks[i],
				timeResolution: 30,
				src: `clip-${i}.mp4`,
				logLevel: 'error',
				maxCacheSize: 512 * 1024 * 1024,
				fps: 30,
			});
		}

		expect(maxLiveIterators).toBe(24);
		expect(closedCount).toBe(6);

		// Reusing an already-open bank must not trigger eviction.
		await cache.keyframeManager.requestKeyframeBank({
			timestamp: 0,
			videoSampleSink: sinks[29],
			timeResolution: 30,
			src: 'clip-29.mp4',
			logLevel: 'error',
			maxCacheSize: 512 * 1024 * 1024,
			fps: 30,
		});
		expect(closedCount).toBe(6);
	} finally {
		cache.dispose('error');
	}
});
