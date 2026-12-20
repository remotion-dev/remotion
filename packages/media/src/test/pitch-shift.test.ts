import {NoReactInternals} from 'remotion/no-react';
import {expect, test} from 'vitest';

const makeSine = ({
	frequency,
	sampleRate,
	durationInSeconds,
}: {
	frequency: number;
	sampleRate: number;
	durationInSeconds: number;
}) => {
	const audio = new Float32Array(sampleRate * durationInSeconds);
	for (let frame = 0; frame < audio.length; frame++) {
		audio[frame] = Math.sin((frame / sampleRate) * frequency * Math.PI * 2);
	}

	return audio;
};

const concatenate = (chunks: Float32Array[]) => {
	const result = new Float32Array(
		chunks.reduce((sum, chunk) => sum + chunk.length, 0),
	);
	let offset = 0;
	for (const chunk of chunks) {
		result.set(chunk, offset);
		offset += chunk.length;
	}

	return result;
};

const estimateFrequency = ({
	audio,
	sampleRate,
}: {
	audio: Float32Array;
	sampleRate: number;
}) => {
	const start = Math.floor(sampleRate * 0.2);
	const end = Math.floor(sampleRate * 0.8);
	let positiveCrossings = 0;
	for (let frame = start + 1; frame < end; frame++) {
		if (audio[frame - 1] <= 0 && audio[frame] > 0) {
			positiveCrossings++;
		}
	}

	return positiveCrossings / ((end - start) / sampleRate);
};

test('changes pitch while preserving the sample count', () => {
	const sampleRate = 48_000;
	const source = makeSine({
		frequency: 440,
		sampleRate,
		durationInSeconds: 1,
	});

	for (const toneFrequency of [0.75, 1.5]) {
		const shifter = new NoReactInternals.StreamingPitchShifter({
			numberOfChannels: 1,
			sampleRate,
		});
		const chunks: Float32Array[] = [];
		for (let frame = 0; frame < source.length; frame += 128) {
			const output = shifter.append(
				[source.slice(frame, frame + 128)],
				toneFrequency,
				null,
			)[0];
			if (output.length > 0) {
				chunks.push(output);
			}
		}

		chunks.push(shifter.finalize()[0]);
		const shifted = concatenate(chunks);
		expect(shifted.length).toBe(source.length);
		expect(estimateFrequency({audio: shifted, sampleRate})).toBeCloseTo(
			440 * toneFrequency,
			-1,
		);
	}
});

test.each([0.4, 2.5])(
	'streaming a change from %s× pitch preserves the sample positions',
	(pitch) => {
		const sampleRate = 48000;
		const source = makeSine({
			frequency: 440,
			sampleRate,
			durationInSeconds: 0.1,
		});
		const shift = (chunkSize: number) => {
			const shifter = new NoReactInternals.StreamingPitchShifter({
				numberOfChannels: 1,
				sampleRate,
			});
			const chunks: Float32Array[] = [];
			// Input sample 205 maps to 512.5 at 0.4× and 82 at 2.5×.
			// The change falls on opposite sides of the first overlap.
			for (let i = 0; i < source.length; i += chunkSize) {
				chunks.push(
					shifter.append(
						[source.subarray(i, i + chunkSize)],
						i === 0 ? pitch : 1,
						i === 0 ? [{sample: 205, toneFrequency: 1}] : null,
					)[0],
				);
			}

			chunks.push(shifter.finalize()[0]);
			return concatenate(chunks);
		};

		const streamed = shift(1600);
		expect(streamed.length).toBe(source.length);
		expect(streamed).toEqual(shift(source.length));
	},
);
