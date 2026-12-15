import {readSync, writeSync} from 'node:fs';
import {setImmediate} from 'node:timers/promises';
import {NoReactInternals} from 'remotion/no-react';
import {cancelErrorMessages, type CancelSignal} from '../make-cancel-signal';

export type PitchCurve = Map<number, {length: number; toneFrequency: number}>;

// Render workers finish out of order. Process the assembled PCM in sample
// order, keeping the overlap across frames and flushing at actual gaps. The
// shifter never emits more samples than it has consumed, so writing in place
// cannot overwrite unread input.
export const applyPitchCurve = async ({
	fd,
	curve,
	headerSize,
	sampleRate,
	cancelSignal,
}: {
	fd: number;
	curve: PitchCurve;
	headerSize: number;
	sampleRate: number;
	cancelSignal: CancelSignal | undefined;
}) => {
	let cancelled = false;
	cancelSignal?.(() => {
		cancelled = true;
	});
	const starts = Array.from(curve.keys()).sort((a, b) => a - b);
	let shifter: InstanceType<
		typeof NoReactInternals.StreamingPitchShifter
	> | null = null;
	let output = 0;
	let processed = 0;
	const bytesPerFrame = 2 * Int16Array.BYTES_PER_ELEMENT;
	const write = (channels: Float32Array[]) => {
		const data = new Int16Array(channels[0].length * 2);
		for (let i = 0; i < channels[0].length; i++) {
			data[i * 2] = Math.max(-32768, Math.min(32767, channels[0][i] * 32768));
			data[i * 2 + 1] = Math.max(
				-32768,
				Math.min(32767, channels[1][i] * 32768),
			);
		}

		writeSync(
			fd,
			data,
			0,
			data.byteLength,
			headerSize + output * bytesPerFrame,
		);
		output += channels[0].length;
	};

	for (let i = 0; i < starts.length; i++) {
		if (processed >= sampleRate) {
			await setImmediate();
			processed = 0;
		}

		if (cancelled) throw new Error(cancelErrorMessages.renderMedia);
		const start = starts[i];
		const {length, toneFrequency} = curve.get(start)!;
		const next = starts[i + 1] ?? Infinity;
		const count = Math.min(length, next - start);
		if (!shifter) {
			shifter = new NoReactInternals.StreamingPitchShifter({
				sampleRate,
				numberOfChannels: 2,
			});
			output = start;
		}

		const pcm = new Int16Array(count * 2);
		readSync(fd, pcm, 0, pcm.byteLength, headerSize + start * bytesPerFrame);
		const channels = [new Float32Array(count), new Float32Array(count)];
		for (let j = 0; j < count; j++) {
			channels[0][j] = pcm[j * 2] / 32768;
			channels[1][j] = pcm[j * 2 + 1] / 32768;
		}

		write(shifter.append(channels, toneFrequency));
		processed += count;
		if (start + count < next) {
			write(shifter.finalize());
			shifter = null;
		}
	}
};
