import {VideoSample, type VideoSampleSink} from 'mediabunny';
import {expect, test} from 'vitest';
import {makeKeyframeBank} from '../video-extraction/keyframe-bank';

const makeSample = ({
	timestamp,
	duration,
}: {
	timestamp: number;
	duration: number;
}) => {
	return new VideoSample(new Uint8Array(4), {
		format: 'RGBA',
		codedWidth: 1,
		codedHeight: 1,
		timestamp,
		duration,
	});
};

const makeVideoSampleSink = (samples: VideoSample[]): VideoSampleSink => {
	return {
		getSample() {
			return Promise.reject(new Error('Not implemented'));
		},
		async *samples() {
			for (const sample of samples) {
				yield sample;
			}
		},
		async *samplesAtTimestamps() {
			yield* [];
		},
	};
};

test('counts a long frame duration toward the buffered range', async () => {
	const samples = [
		makeSample({timestamp: 0.3, duration: 12}),
		makeSample({timestamp: 12.5, duration: 0.03}),
	];

	const bank = await makeKeyframeBank({
		logLevel: 'error',
		src: 'long-duration-frame.mp4',
		videoSampleSink: makeVideoSampleSink(samples),
		timeResolution: 1000,
		initialTimestampRequest: 0,
	});

	expect(bank.getTimestampAvailability(12)).toBe('available');
	expect(bank.getTimestampAvailability(15.31)).toEqual({bufferedUntil: 12.3});

	bank.prepareForDeletion('error', 'test');
	samples[1].close();
});

test.each([30, 60, 120, 240])(
	'keeps at most two decoded frames open for a %i fps source',
	async (sourceFps) => {
		let openFrames = 0;
		const sink: VideoSampleSink = {
			getSample() {
				return Promise.reject(new Error('Not implemented'));
			},
			async *samples() {
				for (let i = 0; i < sourceFps; i++) {
					// Real hardware decoders stall instead of throwing.
					if (openFrames >= 8) {
						throw new Error('Decoder ran out of output surfaces');
					}

					openFrames++;
					const sample = makeSample({
						timestamp: i / sourceFps,
						duration: 1 / sourceFps,
					});
					const originalClose = sample.close.bind(sample);
					let closed = false;
					sample.close = () => {
						if (!closed) {
							closed = true;
							openFrames--;
						}

						originalClose();
					};

					yield sample;
				}
			},
			async *samplesAtTimestamps() {
				yield* [];
			},
		};

		const bank = await makeKeyframeBank({
			logLevel: 'error',
			src: 'limited-decoder-surfaces.mp4',
			videoSampleSink: sink,
			timeResolution: 1000,
			initialTimestampRequest: 0,
		});

		for (let i = 0; i < 12; i++) {
			expect((await bank.getFrameFromTimestamp(i / 30, 30))?.timestamp).toBe(
				i / 30,
			);
			expect(openFrames).toBeLessThanOrEqual(2);
		}

		bank.prepareForDeletion('error', 'test');
		expect(openFrames).toBe(0);
	},
);

test('uses next sample timestamp instead of reported duration while rendering', async () => {
	const samples = [
		makeSample({timestamp: 0, duration: 10}),
		makeSample({timestamp: 1, duration: 0.1}),
	];

	const bank = await makeKeyframeBank({
		logLevel: 'error',
		src: 'wrong-duration-frame.mp4',
		videoSampleSink: makeVideoSampleSink(samples),
		timeResolution: 1000,
		initialTimestampRequest: 0,
	});

	const frame = await bank.getFrameFromTimestamp(1.5, 30);

	expect(frame?.timestamp).toBe(1);

	bank.prepareForDeletion('error', 'test');
});

test.each(['recover', 'end', 'throw'] as const)(
	'retries a failed decoder once and requires progress (%s)',
	async (outcome) => {
		const error = new DOMException('first decoder failed', 'EncodingError');
		const starts: (number | undefined)[] = [];
		const bank = await makeKeyframeBank({
			logLevel: 'error',
			src: 'retry.mp4',
			timeResolution: 1000,
			initialTimestampRequest: 0,
			videoSampleSink: {
				getSample() {
					return Promise.reject(new Error('Not implemented'));
				},
				async *samplesAtTimestamps() {
					yield* [];
				},
				async *samples(start) {
					starts.push(start);
					yield makeSample({timestamp: 0.5, duration: 0.5});
					if (starts.length === 1) throw error;
					if (outcome === 'throw')
						throw new DOMException('second decoder failed', 'EncodingError');
					if (outcome === 'recover')
						yield makeSample({timestamp: 1, duration: 0.5});
				},
			},
		});
		try {
			const read = () => bank.getFrameFromTimestamp(1, 30);
			if (outcome === 'recover') {
				expect((await read())?.timestamp).toBe(1);
			} else {
				// A later read must not turn the failed iterator's EOF into a stale frame.
				await expect(read()).rejects.toBe(error);
				await expect(read()).rejects.toBe(error);
			}

			expect(starts).toHaveLength(2);
			expect(starts[1]).toBe(0.5);
		} finally {
			bank.prepareForDeletion('error', 'test');
		}
	},
);
