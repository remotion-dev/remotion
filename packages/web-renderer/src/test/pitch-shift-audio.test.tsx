import {Audio, Video} from '@remotion/media';
import {Player} from '@remotion/player';
import {ALL_FORMATS, AudioBufferSink, BlobSource, Input} from 'mediabunny';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {Sequence, useCurrentFrame} from 'remotion';
import {expect, test} from 'vitest';
import {renderMediaOnWeb} from '../render-media-on-web';
import {
	makeToneWav,
	pitchShiftAudio,
	speedRampAudio,
} from './fixtures/pitch-shift-audio';
import '../symbol-dispose';

// Measure both requested tones in overlapping regions, where zero crossings
// cannot distinguish which asset was pitch shifted.
const amplitudeAt = (
	audio: Float32Array,
	sampleRate: number,
	range: [number, number],
	frequency: number,
) => {
	let real = 0;
	let imaginary = 0;
	const from = Math.round(range[0] * sampleRate);
	const to = Math.round(range[1] * sampleRate);
	for (let i = from; i < to; i++) {
		const phase = (i / sampleRate) * frequency * Math.PI * 2;
		real += audio[i] * Math.cos(phase);
		imaginary += audio[i] * Math.sin(phase);
	}

	return (2 * Math.hypot(real, imaginary)) / (to - from);
};

test.each([48000, 44100])(
	'keeps %i Hz export audio correct when another Player mounts',
	async (sampleRate) => {
		const container = document.createElement('div');
		document.body.appendChild(container);
		const root = createRoot(container);
		using _preview = {
			[Symbol.dispose]: () => {
				root.unmount();
				container.remove();
			},
		};
		let mountedPreview = false;
		const result = await renderMediaOnWeb({
			licenseKey: 'free-license',
			composition: {...pitchShiftAudio, calculateMetadata: null},
			container: 'wav',
			outputTarget: 'arraybuffer',
			sampleRate,
			onProgress: ({renderedFrames}) => {
				if (mountedPreview || renderedFrames === 0) {
					return;
				}

				mountedPreview = true;
				// Mount another root during export, using a different sample rate.
				flushSync(() => {
					root.render(
						<Player
							acknowledgeRemotionLicense
							component={() => null}
							compositionHeight={100}
							compositionWidth={100}
							durationInFrames={60}
							fps={30}
							sampleRate={sampleRate === 48000 ? 44100 : 48000}
						/>,
					);
				});
			},
		});
		expect(mountedPreview).toBe(true);
		using input = new Input({
			formats: ALL_FORMATS,
			source: new BlobSource(await result.getBlob()),
		});
		const track = await input.getPrimaryAudioTrack();
		expect(track).not.toBeNull();
		const channels = [
			new Float32Array(sampleRate * 2),
			new Float32Array(sampleRate * 2),
		];
		let totalSamples = 0;
		for await (const {buffer, timestamp} of new AudioBufferSink(
			track!,
		).buffers()) {
			expect(timestamp).toBeCloseTo(totalSamples / sampleRate, 5);
			for (let channel = 0; channel < 2; channel++) {
				channels[channel].set(buffer.getChannelData(channel), totalSamples);
			}

			totalSamples += buffer.length;
		}

		expect(totalSamples).toBe(sampleRate * 2);
		for (let channel = 0; channel < 2; channel++) {
			const sourceFrequency = channel === 0 ? 440 : 660;
			const lower = sourceFrequency * 0.75;
			// Authored speed is compensated before the deliberate pitch multiplier.
			const higher = sourceFrequency * 1.5;
			const audio = channels[channel];
			expect(amplitudeAt(audio, sampleRate, [0.2, 0.4], lower)).toBeGreaterThan(
				0.2,
			);
			expect(
				amplitudeAt(audio, sampleRate, [0.2, 0.4], sourceFrequency),
			).toBeLessThan(0.02);
			expect(
				amplitudeAt(audio, sampleRate, [0.65, 0.85], lower),
			).toBeGreaterThan(0.2);
			expect(
				amplitudeAt(audio, sampleRate, [0.65, 0.85], higher),
			).toBeGreaterThan(0.15);
			expect(
				amplitudeAt(audio, sampleRate, [1.1, 1.3], higher),
			).toBeGreaterThan(0.15);
			expect(
				amplitudeAt(audio, sampleRate, [1.55, 1.7], sourceFrequency),
			).toBeGreaterThan(0.2);
			expect(
				audio
					.subarray(Math.round(1.8 * sampleRate), Math.round(1.96 * sampleRate))
					.every((sample) => sample === 0),
			).toBe(true);
			// Even a one-frame clip must be flushed before finalizing the output.
			expect(
				audio
					.subarray(Math.round((59 / 30) * sampleRate))
					.some((sample) => Math.abs(sample) > 0.1),
			).toBe(true);

			// A reset at each video frame produces discontinuities in this sine wave.
			for (let frame = 3; frame < 12; frame++) {
				const boundary = Math.round((frame / 30) * sampleRate);
				expect(Math.abs(audio[boundary] - audio[boundary - 1])).toBeLessThan(
					0.05,
				);
			}
		}
	},
);

test('rejects changing toneFrequency, including after a silent gap', async () => {
	const src = makeToneWav();
	for (const initialFrequency of [1, 0.75]) {
		const Component: React.FC = () => {
			const frame = useCurrentFrame();
			return (
				<Audio
					src={src}
					muted={frame === 1}
					toneFrequency={frame < 2 ? initialFrequency : 1.5}
				/>
			);
		};

		await expect(
			renderMediaOnWeb({
				licenseKey: 'free-license',
				composition: {
					...pitchShiftAudio,
					component: Component,
					durationInFrames: 3,
					calculateMetadata: null,
				},
				container: 'wav',
				outputTarget: 'arraybuffer',
			}),
		).rejects.toThrow(
			`The \`toneFrequency\` prop of <Audio> must not change over time, but it changed from ${initialFrequency} to 1.5 between frame 1 and frame 2. See: https://www.remotion.dev/docs/media/audio#tonefrequency`,
		);
	}
});

test('renders a partial frame range with video and pitch shifts Video audio', async () => {
	const renderedVideo = await renderMediaOnWeb({
		licenseKey: 'free-license',
		composition: {...pitchShiftAudio, calculateMetadata: null},
		frameRange: [15, 44],
		outputTarget: 'arraybuffer',
	});
	const src = URL.createObjectURL(await renderedVideo.getBlob());
	try {
		const Component: React.FC = () => <Video src={src} toneFrequency={0.8} />;
		const result = await renderMediaOnWeb({
			licenseKey: 'free-license',
			composition: {
				...pitchShiftAudio,
				component: Component,
				durationInFrames: 30,
				calculateMetadata: null,
			},
			container: 'wav',
			outputTarget: 'arraybuffer',
		});
		using input = new Input({
			formats: ALL_FORMATS,
			source: new BlobSource(await result.getBlob()),
		});
		const track = await input.getPrimaryAudioTrack();
		const audio = new Float32Array(48000);
		let totalSamples = 0;
		for await (const {buffer, timestamp} of new AudioBufferSink(
			track!,
		).buffers()) {
			expect(timestamp).toBeCloseTo(totalSamples / 48000, 5);
			audio.set(buffer.getChannelData(0), totalSamples);
			totalSamples += buffer.length;
		}

		expect(totalSamples).toBe(48000);
		expect(
			amplitudeAt(audio, 48000, [0.2, 0.4], 440 * 0.75 * 0.8),
		).toBeGreaterThan(0.1);
		expect(
			amplitudeAt(audio, 48000, [0.65, 0.85], 440 * 1.5 * 0.8),
		).toBeGreaterThan(0.1);
	} finally {
		URL.revokeObjectURL(src);
	}
});

test.each([0.01, 2])(
	'flushes short clips and muted gaps at toneFrequency=%s',
	async (toneFrequency) => {
		const src = makeToneWav();
		const fps = 59.94;
		const sampleRate = 44100;
		const Component: React.FC = () => {
			const frame = useCurrentFrame();
			return (
				<Audio src={src} toneFrequency={toneFrequency} muted={frame === 4} />
			);
		};

		const result = await renderMediaOnWeb({
			licenseKey: 'free-license',
			composition: {
				...pitchShiftAudio,
				component: Component,
				fps,
				durationInFrames: 8,
				calculateMetadata: null,
			},
			frameRange: [2, 7],
			container: 'wav',
			outputTarget: 'arraybuffer',
			sampleRate,
		});
		using input = new Input({
			formats: ALL_FORMATS,
			source: new BlobSource(await result.getBlob()),
		});
		const track = await input.getPrimaryAudioTrack();
		const rangeStartSample = Math.round((2 * sampleRate) / fps);
		const audio = new Float32Array(
			Math.round((8 * sampleRate) / fps) - rangeStartSample,
		);
		let totalSamples = 0;
		for await (const {buffer, timestamp} of new AudioBufferSink(
			track!,
		).buffers()) {
			expect(timestamp).toBeCloseTo(totalSamples / sampleRate, 5);
			audio.set(buffer.getChannelData(0), totalSamples);
			totalSamples += buffer.length;
		}

		expect(totalSamples).toBe(audio.length);
		const gapStart = Math.round((4 * sampleRate) / fps) - rangeStartSample;
		const gapEnd = Math.round((5 * sampleRate) / fps) - rangeStartSample;
		expect(
			audio.subarray(0, gapStart).some((sample) => Math.abs(sample) > 0.1),
		).toBe(true);
		expect(
			audio.subarray(gapStart, gapEnd).every((sample) => sample === 0),
		).toBe(true);
		expect(
			audio.subarray(gapEnd).some((sample) => Math.abs(sample) > 0.1),
		).toBe(true);
	},
);

// KINO-7177: measure the encoded result, including inherited speed and opt-out.
test.each([true, undefined])(
	'exports clip speed with preservePitch=%s',
	async (preservePitch) => {
		const src = makeToneWav();
		for (const Tag of [Audio, Video]) {
			const Component: React.FC = () => (
				<Sequence playbackRate={1.5}>
					<Tag
						src={src}
						playbackRate={1.4}
						preservePitch={preservePitch}
						toneFrequency={0.8}
					/>
				</Sequence>
			);
			const result = await renderMediaOnWeb({
				licenseKey: 'free-license',
				composition: {
					...pitchShiftAudio,
					component: Component,
					durationInFrames: 12,
					calculateMetadata: null,
				},
				container: 'wav',
				outputTarget: 'arraybuffer',
			});
			using input = new Input({
				formats: ALL_FORMATS,
				source: new BlobSource(await result.getBlob()),
			});
			const track = await input.getPrimaryAudioTrack();
			const samples = new Float32Array(19200);
			let offset = 0;
			for await (const {buffer} of new AudioBufferSink(track!).buffers()) {
				samples.set(buffer.getChannelData(0), offset);
				offset += buffer.length;
			}

			expect(offset).toBe(samples.length);
			const expected = 440 * 0.8 * (preservePitch ? 1 : 1.4 * 1.5);
			expect(amplitudeAt(samples, 48000, [0.1, 0.3], expected)).toBeGreaterThan(
				0.15,
			);
			expect(
				amplitudeAt(
					samples,
					48000,
					[0.1, 0.3],
					preservePitch ? expected * 2.1 : expected / 2.1,
				),
			).toBeLessThan(0.03);
		}
	},
);

const renderRamp = async ({
	component,
	fps,
	frameRange,
}: {
	component: React.FC;
	fps: number;
	frameRange: [number, number];
}) => {
	const sampleRate = 48000;
	const result = await renderMediaOnWeb({
		licenseKey: 'free-license',
		composition: {...speedRampAudio, component, fps, calculateMetadata: null},
		frameRange,
		container: 'wav',
		outputTarget: 'arraybuffer',
		sampleRate,
	});
	using input = new Input({
		formats: ALL_FORMATS,
		source: new BlobSource(await result.getBlob()),
	});
	const track = await input.getPrimaryAudioTrack();
	const frames = frameRange[1] - frameRange[0] + 1;
	const audio = new Float32Array(Math.round((frames * sampleRate) / fps));
	let written = 0;
	for await (const {buffer, timestamp} of new AudioBufferSink(
		track!,
	).buffers()) {
		expect(timestamp).toBeCloseTo(written / sampleRate, 5);
		audio.set(buffer.getChannelData(0), written);
		written += buffer.length;
	}

	expect(written).toBe(audio.length);
	return {audio, sampleRate};
};

test('exports speed and pitch callbacks through a loop and a partial render', async () => {
	const sampled: number[] = [];
	const rate = (frame: number) => {
		sampled.push(frame);
		return 1;
	};

	const {audio, sampleRate} = await renderRamp({
		component: () => (
			<Sequence playbackRate={rate}>
				<speedRampAudio.component />
			</Sequence>
		),
		fps: 30,
		frameRange: [3, 42],
	});
	// The second block stops at the end of the 60-frame composition.
	expect(sampled).toEqual(Array.from({length: 60}, (_, frame) => frame));
	for (const [start, end, frequency] of [
		[0.1, 0.3, 330],
		[0.5, 0.8, 440],
		[1, 1.3, 660],
	]) {
		expect(
			amplitudeAt(audio, sampleRate, [start, end], frequency),
		).toBeGreaterThan(0.2);
	}
});

test('a single exported frame contains both sides of a fractional parent loop', async () => {
	const src = makeToneWav();
	for (const from of [0, 1]) {
		const {audio, sampleRate} = await renderRamp({
			component: () => (
				<Sequence
					loop
					durationInFrames={11}
					playbackRate={(f) => (f < 3 ? 1 : 1.5)}
				>
					<Audio
						src={src}
						from={from}
						loopBehavior="extend"
						volume={(f) => (f < 11 ? 1 : 0.5)}
					/>
				</Sequence>
			),
			fps: 30,
			frameRange: [8, 8],
		});
		// The parent reaches source frame 11 at output frame 8 1/3.
		// The new pass starts at 1x with the extended volume callback.
		expect(amplitudeAt(audio, sampleRate, [0, 0.01], 660)).toBeGreaterThan(
			0.25,
		);
		const after = amplitudeAt(audio, sampleRate, [0.013, 0.032], 440);
		if (from === 0) {
			expect(after).toBeGreaterThan(0.12);
			expect(after).toBeLessThan(0.18);
		} else {
			expect(after).toBe(0);
		}
	}
});

test('keeps the pitch of a one-frame clip with one analysis window', async () => {
	const src = makeToneWav();
	// 1600 output samples at 0.64× give exactly 1024 samples to search.
	const {audio, sampleRate} = await renderRamp({
		component: () => (
			<Sequence durationInFrames={1}>
				<Audio src={src} playbackRate={() => 0.64} preservePitch />
			</Sequence>
		),
		fps: 30,
		frameRange: [0, 0],
	});
	expect(amplitudeAt(audio, sampleRate, [0, 1 / 30], 440)).toBeGreaterThan(
		0.25,
	);
});

test('preserves a stereo tone on a very slow partial speed ramp', async () => {
	const src = makeToneWav();
	const sampled: number[] = [];
	const rate = (frame: number) => {
		sampled.push(frame);
		return 0.01 + frame / 10_000;
	};

	const {audio, sampleRate} = await renderRamp({
		component: () => <Audio src={src} playbackRate={rate} preservePitch />,
		fps: 30,
		frameRange: [3, 11],
	});
	expect(amplitudeAt(audio, sampleRate, [0, 0.3], 440)).toBeGreaterThan(0.25);
	// The cut needs one second of context and two frames of lookahead.
	expect(sampled).toEqual(Array.from({length: 32}, (_, frame) => frame));
});

test('preserves a steady tone through a steep continuous speed ramp', async () => {
	const src = makeToneWav();
	const {audio, sampleRate} = await renderRamp({
		component: () => (
			<Audio src={src} playbackRate={(f) => 0.5 + f / 60} preservePitch />
		),
		fps: 120,
		frameRange: [0, 59],
	});
	for (const start of [0.03, 0.28]) {
		expect(
			amplitudeAt(audio, sampleRate, [start, start + 0.18], 440),
		).toBeGreaterThan(0.2);
	}
});

test('a neutral pitch callback leaves the last frame of a speed ramp intact', async () => {
	const src = makeToneWav();
	const playbackRate = (f: number) => 0.5 + f / 120;
	const render = (toneFrequency: number | (() => number)) =>
		renderRamp({
			component: () => (
				<Audio
					src={src}
					loop
					playbackRate={playbackRate}
					toneFrequency={toneFrequency}
				/>
			),
			fps: 30,
			frameRange: [59, 59],
		});
	const reference = await render(1);
	const {audio} = await render(() => 1);
	expect(audio.some((value) => Math.abs(value) > 0.1)).toBe(true);
	expect(audio.findIndex((value, i) => value !== reference.audio[i])).toBe(-1);
});

test('preserves pitch on both sides of a speed change inside a frame', async () => {
	const src = makeToneWav();
	const {audio, sampleRate} = await renderRamp({
		component: () => (
			<Sequence loop durationInFrames={4} playbackRate={(f) => (f < 1 ? 1 : 2)}>
				<Audio src={src} preservePitch />
			</Sequence>
		),
		fps: 5,
		frameRange: [2, 2],
	});
	// The speed drops from 2x to 1x after 4800 samples.
	expect(amplitudeAt(audio, sampleRate, [0.02, 0.08], 440)).toBeGreaterThan(
		0.2,
	);
	expect(amplitudeAt(audio, sampleRate, [0.12, 0.18], 440)).toBeGreaterThan(
		0.2,
	);
});

test('a fast parent plays both pitch changes at a fractional loop boundary', async () => {
	const src = makeToneWav();
	for (const playbackRate of [1.5, () => 1.5]) {
		const {audio, sampleRate} = await renderRamp({
			component: () => (
				<Sequence playbackRate={(f) => (f < 6 ? 2 : 1)}>
					<Audio
						src={src}
						loop
						trimAfter={5}
						playbackRate={playbackRate}
						toneFrequency={(f) => (f < 1 ? 1 : 0.75)}
					/>
				</Sequence>
			),
			fps: 5,
			frameRange: [5, 5],
		});
		// At 3×, frame 5 starts the fourth pass through the five-frame source.
		// The pitch changes at local frame 1, halfway through the output frame.
		expect(amplitudeAt(audio, sampleRate, [0.02, 0.08], 1320)).toBeGreaterThan(
			0.2,
		);
		expect(amplitudeAt(audio, sampleRate, [0.12, 0.18], 990)).toBeGreaterThan(
			0.2,
		);
	}
});

test('restarts a looping media ramp and pitch at the exact source cut', async () => {
	const src = makeToneWav();
	for (const behavior of ['repeat', 'extend'] as const) {
		const {audio, sampleRate} = await renderRamp({
			component: () => (
				<Audio
					src={src}
					loop
					loopBehavior={behavior}
					trimAfter={4}
					playbackRate={(f) => (f < 1 ? 1 : 2)}
					toneFrequency={(f) => (f < 1 ? 1.5 : 1)}
				/>
			),
			fps: 5,
			frameRange: [2, 2],
		});
		expect(amplitudeAt(audio, sampleRate, [0.02, 0.08], 880)).toBeGreaterThan(
			0.2,
		);
		const after = behavior === 'repeat' ? 660 : 880;
		expect(amplitudeAt(audio, sampleRate, [0.12, 0.18], after)).toBeGreaterThan(
			0.2,
		);
	}
});

test('keeps a full audio frame at a fractional loop origin after many passes', async () => {
	const src = makeToneWav();
	const {audio, sampleRate} = await renderRamp({
		component: () => (
			<Sequence loop durationInFrames={5} playbackRate={() => 1.5}>
				<Audio src={src} playbackRate={(f) => (f < 1 ? 1 : 2)} />
			</Sequence>
		),
		fps: 30,
		frameRange: [34, 34],
	});
	// The pass starts at 33 1/3, putting frame 34 exactly at the
	// child's speed change. All 1600 samples play at 1.5 × 2.
	expect(amplitudeAt(audio, sampleRate, [0, 0.033], 1320)).toBeGreaterThan(
		0.25,
	);
});

test.each([false, true])(
	'partial renders keep the phase of speed and pitch ramps (parent loop %s)',
	async (loop) => {
		const src = makeToneWav();
		const component = () => (
			<Sequence
				durationInFrames={loop ? 23 : 120}
				loop={loop}
				playbackRate={(f) => 0.75 + f / 60}
			>
				<Audio
					src={src}
					loop
					loopBehavior="extend"
					playbackRate={(f) => 0.5 + f / 80}
					toneFrequency={(f) => 0.75 + f / 100}
					preservePitch
				/>
			</Sequence>
		);
		const fps = 30;
		const full = await renderRamp({component, fps, frameRange: [0, 59]});
		const samplesPerFrame = full.sampleRate / fps;
		for (const [first, last] of [
			[13, 38],
			[29, 45],
			[30, 30],
		]) {
			const {audio} = await renderRamp({
				component,
				fps,
				frameRange: [first, last],
			});
			const offset = first * samplesPerFrame;
			expect(audio.some((value) => Math.abs(value) > 0.1)).toBe(true);
			expect(
				audio.findIndex((value, i) => value !== full.audio[offset + i]),
			).toBe(-1);
		}
	},
);
