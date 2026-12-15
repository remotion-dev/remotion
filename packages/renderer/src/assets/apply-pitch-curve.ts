import {readSync, writeSync} from 'node:fs';
import {setImmediate} from 'node:timers/promises';
import {NoReactInternals, type InlineAudioAsset} from 'remotion/no-react';
import {cancelErrorMessages, type CancelSignal} from '../make-cancel-signal';
import {getPitchBlock, PITCH_CROSSFADE_SECONDS} from './pitch-block';

type PitchFrame = {
	frame: number;
	start: number;
	length: number;
	toneFrequency: number;
	changes: NonNullable<InlineAudioAsset['pitchCurve']>['changes'];
	// Only padding and partially trimmed frames need a second copy.
	pcm: Int16Array | null;
};

export type PitchCurve = {
	fps: number;
	frames: Map<number, PitchFrame>;
};

const bytesPerSample = 2 * Int16Array.BYTES_PER_ELEMENT;

// Workers finish in arbitrary order. Shift each block in composition order,
// leaving the unshifted lookahead in the file for the next block. The same
// block rendered on two different machines sees exactly the same samples.
export const applyPitchCurve = async ({
	fd,
	curve,
	headerSize,
	sampleRate,
	outputLength,
	cancelSignal,
}: {
	fd: number;
	curve: PitchCurve;
	headerSize: number;
	sampleRate: number;
	outputLength: number;
	cancelSignal: CancelSignal | undefined;
}) => {
	let cancelled = false;
	cancelSignal?.(() => {
		cancelled = true;
	});
	const frames = Array.from(curve.frames.values()).sort(
		(a, b) => a.frame - b.frame,
	);
	const fade = Math.round(sampleRate * PITCH_CROSSFADE_SECONDS);
	let overlap: Float32Array[] | null = null;
	for (let i = 0; i < frames.length; ) {
		if (cancelled) throw new Error(cancelErrorMessages.renderMedia);
		const first = frames[i];
		if (first.start >= outputLength) break;
		const block = getPitchBlock(first.frame, curve.fps);
		const begin = i;
		let end = i;
		let length = 0;
		let writeLength = 0;
		while (end < frames.length && frames[end].frame < block.through) {
			const frame = frames[end];
			if (frame.start !== first.start + length) break;
			length += frame.length;
			end++;
			if (frame.frame < block.end) {
				writeLength = length;
				i = end;
			}
		}

		const shifter = new NoReactInternals.StreamingPitchShifter({
			sampleRate,
			numberOfChannels: 2,
		});
		const shifted = [new Float32Array(length), new Float32Array(length)];
		let offset = 0;
		const append = (channels: Float32Array[]) => {
			shifted[0].set(channels[0], offset);
			shifted[1].set(channels[1], offset);
			offset += channels[0].length;
		};

		for (let j = begin; j < end; j++) {
			const frame = frames[j];
			const pcm = frame.pcm ?? new Int16Array(frame.length * 2);
			if (frame.pcm === null) {
				readSync(
					fd,
					pcm,
					0,
					pcm.byteLength,
					headerSize + frame.start * bytesPerSample,
				);
			}

			const channels = [
				new Float32Array(frame.length),
				new Float32Array(frame.length),
			];
			for (let sample = 0; sample < frame.length; sample++) {
				channels[0][sample] = pcm[sample * 2] / 32768;
				channels[1][sample] = pcm[sample * 2 + 1] / 32768;
			}

			append(shifter.append(channels, frame.toneFrequency, frame.changes));
		}

		append(shifter.finalize());
		// Mix the two solutions over one hop. Do not bridge silent gaps.
		const from = Math.max(0, -first.start);
		const to = Math.min(writeLength, outputLength - first.start);
		if (to > from) {
			const data = new Int16Array((to - from) * 2);
			for (let sample = from; sample < to; sample++) {
				const weight =
					overlap && sample < overlap[0].length
						? 0.5 +
							0.5 * Math.cos((Math.PI * (sample + 1)) / (overlap[0].length + 1))
						: 0;
				for (let channel = 0; channel < 2; channel++) {
					const value =
						shifted[channel][sample] * (1 - weight) +
						(weight && overlap ? overlap[channel][sample] * weight : 0);
					data[(sample - from) * 2 + channel] = Math.max(
						-32768,
						Math.min(32767, value * 32768),
					);
				}
			}

			writeSync(
				fd,
				data,
				0,
				data.byteLength,
				headerSize + (first.start + from) * bytesPerSample,
			);
		}

		overlap =
			length > writeLength
				? shifted.map((channel) =>
						channel.subarray(writeLength, writeLength + fade),
					)
				: null;
		await setImmediate();
	}
};
