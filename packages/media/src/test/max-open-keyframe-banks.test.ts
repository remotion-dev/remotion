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

test('evicts stale finished-clip banks and awaits iterator close before opening the next bank', async () => {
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
				for (let frame = 0; frame < 10; frame++) {
					yield makeSample(frame / 30);
				}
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
		// Sequential timeline: each clip plays for 5 frames before moving to the next.
		// By the time clip 24 opens, clip 0 has been idle for 120+ global requests and is evicted.
		for (let i = 0; i < 30; i++) {
			for (let frame = 0; frame < 5; frame++) {
				await cache.keyframeManager.requestKeyframeBank({
					timestamp: frame / 30,
					videoSampleSink: sinks[i],
					timeResolution: 30,
					src: `clip-${i}.mp4`,
					logLevel: 'error',
					maxCacheSize: 512 * 1024 * 1024,
					fps: 30,
				});
			}
		}

		expect(maxLiveIterators).toBe(24);
		expect(closedCount).toBe(6);
	} finally {
		cache.dispose('error');
	}
});

test('does not thrash a 30-clip video wall active across consecutive frames', async () => {
	const cache = makeMediaCache();
	const opensPerClip = Array.from({length: 30}, () => 0);

	const makeSink = (id: number): VideoSampleSink => ({
		getSample() {
			return Promise.reject(new Error('Not implemented'));
		},
		async *samples() {
			opensPerClip[id]++;
			for (let frame = 0; frame < 10; frame++) {
				yield makeSample(frame / 30);
			}
		},
		async *samplesAtTimestamps() {
			yield* [];
		},
	});

	const sinks = Array.from({length: 30}, (_, i) => makeSink(i));

	try {
		for (let frame = 0; frame < 5; frame++) {
			for (let i = 0; i < 30; i++) {
				const bank = await cache.keyframeManager.requestKeyframeBank({
					timestamp: frame / 30,
					videoSampleSink: sinks[i],
					timeResolution: 30,
					src: `wall-${i}.mp4`,
					logLevel: 'error',
					maxCacheSize: 512 * 1024 * 1024,
					fps: 30,
				});
				expect(bank).not.toBeNull();
				await bank!.getFrameFromTimestamp(frame / 30, 30);
			}
		}

		// Every clip in the 30-tile wall should have opened exactly once across all 5 frames.
		expect(opensPerClip.every((count) => count === 1)).toBe(true);
	} finally {
		cache.dispose('error');
	}
});
