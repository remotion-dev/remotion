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

test('exports speed and pitch callbacks through a loop and a partial render', async () => {
	const sampleRate = 48000;
	const sampled: number[] = [];
	const rate = (frame: number) => {
		sampled.push(frame);
		return 1;
	};

	const result = await renderMediaOnWeb({
		licenseKey: 'free-license',
		composition: {
			...speedRampAudio,
			component: () => (
				<Sequence playbackRate={rate}>
					<speedRampAudio.component />
				</Sequence>
			),
			calculateMetadata: null,
		},
		frameRange: [3, 47],
		container: 'wav',
		outputTarget: 'arraybuffer',
		sampleRate,
	});
	expect(sampled).toEqual(Array.from({length: 48}, (_, frame) => frame));
	using input = new Input({
		formats: ALL_FORMATS,
		source: new BlobSource(await result.getBlob()),
	});
	const track = await input.getPrimaryAudioTrack();
	const audio = new Float32Array(sampleRate * 1.5);
	let written = 0;
	for await (const {buffer, timestamp} of new AudioBufferSink(
		track!,
	).buffers()) {
		expect(timestamp).toBeCloseTo(written / sampleRate, 5);
		audio.set(buffer.getChannelData(0), written);
		written += buffer.length;
	}

	expect(written).toBe(audio.length);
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
