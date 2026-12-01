import {Player} from '@remotion/player';
import React from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {Internals, type ScheduleAudioNodeOptions, Sequence} from 'remotion';
import {expect, test} from 'vitest';
import {Audio} from '../audio/audio';
import {Video} from '../video/video';

type ToneFrequencyProps = {
	readonly toneFrequency: number;
	readonly playbackRate: number;
	readonly preservePitch: boolean | undefined;
};

const makeSineWaveUrl = ({
	frequency,
	sampleRate,
	durationInSeconds,
}: {
	frequency: number;
	sampleRate: number;
	durationInSeconds: number;
}) => {
	const numberOfFrames = sampleRate * durationInSeconds;
	const bytesPerSample = 2;
	const dataLength = numberOfFrames * bytesPerSample;
	const buffer = new ArrayBuffer(44 + dataLength);
	const view = new DataView(buffer);
	const writeString = (offset: number, value: string) => {
		for (let index = 0; index < value.length; index++) {
			view.setUint8(offset + index, value.charCodeAt(index));
		}
	};

	writeString(0, 'RIFF');
	view.setUint32(4, 36 + dataLength, true);
	writeString(8, 'WAVE');
	writeString(12, 'fmt ');
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, sampleRate * bytesPerSample, true);
	view.setUint16(32, bytesPerSample, true);
	view.setUint16(34, bytesPerSample * 8, true);
	writeString(36, 'data');
	view.setUint32(40, dataLength, true);

	for (let frame = 0; frame < numberOfFrames; frame++) {
		const sample = Math.round(
			Math.sin((frame / sampleRate) * frequency * Math.PI * 2) * 16_000,
		);
		view.setInt16(44 + frame * bytesPerSample, sample, true);
	}

	return URL.createObjectURL(new Blob([buffer], {type: 'audio/wav'}));
};

const waitFor = async (predicate: () => boolean) => {
	const start = Date.now();
	while (Date.now() - start < 10_000) {
		if (predicate()) {
			return;
		}

		await new Promise((resolve) => setTimeout(resolve, 10));
	}

	throw new Error('Timed out while waiting for preview audio buffers.');
};

const estimateFrequency = ({
	audio,
	sampleRate,
}: {
	audio: Float32Array;
	sampleRate: number;
}) => {
	let positiveCrossings = 0;
	for (let frame = 1; frame < audio.length; frame++) {
		if (audio[frame - 1] <= 0 && audio[frame] > 0) {
			positiveCrossings++;
		}
	}

	return positiveCrossings / (audio.length / sampleRate);
};

// KINO-7177: authored and viewing speeds have independent pitch controls.
test('Audio and Video independently control authored and viewing-speed pitch', async () => {
	const src = makeSineWaveUrl({
		frequency: 440,
		sampleRate: 48_000,
		durationInSeconds: 1,
	});
	const verify = async (
		component: React.ComponentType<ToneFrequencyProps>,
		sampleRate: number,
		{
			playbackRate,
			parentRate,
			preservePitch,
		}: {
			playbackRate: number;
			parentRate: number;
			preservePitch: boolean | undefined;
		},
	) => {
		const scheduled = new Map<
			AudioBufferSourceNode,
			ScheduleAudioNodeOptions
		>();
		const container = document.createElement('div');
		document.body.appendChild(container);
		const root = createRoot(container);
		let setToneFrequency: React.Dispatch<React.SetStateAction<number>> | null =
			null;
		let setPlayerSpeed: React.Dispatch<React.SetStateAction<number>> | null =
			null;
		let setPlayerPreservePitch: React.Dispatch<
			React.SetStateAction<boolean | undefined>
		> | null = null;
		const StatefulComposition: React.FC = () => {
			const [toneFrequency, setCurrentToneFrequency] = React.useState(1);
			setToneFrequency = setCurrentToneFrequency;
			const shared = React.useContext(Internals.SharedAudioContext);
			const recording = React.useMemo(() => {
				if (!shared) return null;
				return {
					...shared,
					scheduleAudioNode: (options: ScheduleAudioNodeOptions) => {
						const result = shared.scheduleAudioNode(options);
						if (result.type === 'started') scheduled.set(options.node, options);
						return result;
					},
					unscheduleAudioNode: (node: AudioBufferSourceNode) => {
						scheduled.delete(node);
						return shared.unscheduleAudioNode(node);
					},
				};
			}, [shared]);

			return (
				<Internals.SharedAudioContext.Provider value={recording}>
					<Sequence playbackRate={parentRate}>
						{React.createElement(component, {
							toneFrequency,
							playbackRate,
							preservePitch,
						})}
					</Sequence>
				</Internals.SharedAudioContext.Provider>
			);
		};

		const StatefulPlayer = () => {
			const [playerSpeed, setSpeed] = React.useState(1);
			const [playerPreservePitch, setPitch] = React.useState<
				boolean | undefined
			>(undefined);
			setPlayerSpeed = setSpeed;
			setPlayerPreservePitch = setPitch;
			return (
				<Player
					playbackRate={playerSpeed}
					preservePitch={playerPreservePitch}
					acknowledgeRemotionLicense
					component={StatefulComposition}
					compositionHeight={100}
					compositionWidth={100}
					durationInFrames={30}
					fps={30}
					sampleRate={sampleRate}
					inputProps={{}}
				/>
			);
		};

		root.render(<StatefulPlayer />);

		try {
			const getScheduledFrequency = async () => {
				await waitFor(() => scheduled.size >= 8);
				const slices = [...scheduled.values()];
				const start = Math.min(...slices.map((slice) => slice.scheduledTime));
				const end = Math.max(
					...slices.map(
						({scheduledTime, duration, node}) =>
							scheduledTime + duration / node.playbackRate.value,
					),
				);
				const output = new OfflineAudioContext(
					1,
					Math.ceil((end - start) * sampleRate),
					sampleRate,
				);
				for (const {node, scheduledTime, offset, duration} of slices) {
					expect(node.context.sampleRate).toBe(sampleRate);
					const source = output.createBufferSource();
					source.buffer = node.buffer;
					source.playbackRate.value = node.playbackRate.value;
					source.connect(output.destination);
					source.start(scheduledTime - start, offset);
					source.stop(
						scheduledTime - start + duration / node.playbackRate.value,
					);
				}

				const rendered = await output.startRendering();
				return estimateFrequency({
					audio: rendered.getChannelData(0),
					sampleRate,
				});
			};

			expect(await getScheduledFrequency()).toBeCloseTo(
				440 * (preservePitch ? 1 : playbackRate * parentRate),
				-1,
			);
			scheduled.clear();
			if (!setToneFrequency) {
				throw new Error('Composition did not mount.');
			}

			flushSync(() => setToneFrequency?.(1.5));
			expect(await getScheduledFrequency()).toBeCloseTo(
				660 * (preservePitch ? 1 : playbackRate * parentRate),
				-1,
			);

			scheduled.clear();
			flushSync(() => setPlayerSpeed?.(1.5));
			expect(await getScheduledFrequency()).toBeCloseTo(
				990 * (preservePitch ? 1 : playbackRate * parentRate),
				-1,
			);

			scheduled.clear();
			flushSync(() => setPlayerPreservePitch?.(true));
			expect(await getScheduledFrequency()).toBeCloseTo(
				660 * (preservePitch ? 1 : playbackRate * parentRate),
				-1,
			);
		} finally {
			root.unmount();
			container.remove();
		}
	};

	const AudioComposition: React.FC<ToneFrequencyProps> = ({
		toneFrequency,
		playbackRate,
		preservePitch,
	}) => (
		<Audio
			disallowFallbackToHtml5Audio
			logLevel="error"
			src={src}
			toneFrequency={toneFrequency}
			playbackRate={playbackRate}
			preservePitch={preservePitch}
		/>
	);
	const VideoComposition: React.FC<ToneFrequencyProps> = ({
		toneFrequency,
		playbackRate,
		preservePitch,
	}) => (
		<Video
			disallowFallbackToOffthreadVideo
			headless
			logLevel="error"
			src={src}
			toneFrequency={toneFrequency}
			playbackRate={playbackRate}
			preservePitch={preservePitch}
		/>
	);

	try {
		for (const sampleRate of [48000, 44100]) {
			for (const options of [
				{playbackRate: 1, parentRate: 1, preservePitch: undefined},
				{playbackRate: 1.4, parentRate: 1, preservePitch: undefined},
				{playbackRate: 1.4, parentRate: 1, preservePitch: false},
				{playbackRate: 0.5, parentRate: 1, preservePitch: true},
				{playbackRate: 1.4, parentRate: 1.5, preservePitch: true},
			]) {
				await verify(AudioComposition, sampleRate, options);
				await verify(VideoComposition, sampleRate, options);
			}
		}
	} finally {
		URL.revokeObjectURL(src);
	}
});
