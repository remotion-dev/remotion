import {NoReactInternals} from 'remotion/no-react';
import type {AudioBufferSlice} from '../make-iterator-with-priming';
import type {MediaTiming} from '../media-timing';
import {makeAudioBufferSlice} from './pitch-shift';

// Decode sequentially, but queue audio in composition seconds. The decoder's
// continuous timestamps cross loop boundaries. A seek starts a new iterator
// whose first sample is anchored to the same source position as the video.
export async function* rampAudioIterator({
	signal,
	iterator,
	getTiming,
	start,
	sourceStart,
	mediaDuration,
	globalPitch,
}: {
	signal: AbortSignal;
	iterator: AsyncGenerator<AudioBufferSlice, void, unknown>;
	getTiming: () => MediaTiming | null;
	start: number;
	sourceStart: number;
	mediaDuration: number;
	globalPitch: number;
}): AsyncGenerator<AudioBufferSlice, void, unknown> {
	try {
		let next = await iterator.next();
		const initial = getTiming();
		if (next.done || !initial || signal.aborted) return;
		const {numberOfChannels, sampleRate} = next.value.buffer.buffer;
		const {fps} = initial;
		const firstFrame = start * fps;
		const firstPosition = initial.positionAt(
			firstFrame,
			mediaDuration,
		).position;
		const shifter =
			initial.dynamicPitch ||
			globalPitch !== 1 ||
			initial.getWindow(firstFrame, 1, mediaDuration).toneFrequency !== 1
				? new NoReactInternals.StreamingPitchShifter({
						numberOfChannels,
						sampleRate,
					})
				: null;
		let written = 0;
		let read = 0;
		for (let frame = firstFrame; !signal.aborted && !next.done; frame++) {
			const timing = getTiming();
			if (!timing) return;
			const length = Math.min(1, timing.durationInFrames - frame);
			if (length <= 0) break;

			const window = timing.getWindow(frame, length, mediaDuration);
			const from = sourceStart + (window.position - firstPosition) / fps;
			const end = Math.round(
				((frame + length - firstFrame) * sampleRate) / fps,
			);
			const count = end - read;
			if (count <= 0) continue;
			const planar = Array.from(
				{length: numberOfChannels},
				() => new Float32Array(count),
			);
			let index = 0;
			while (index < count && !next.done && !signal.aborted) {
				const slice = next.value;
				const {buffer} = slice.buffer;
				const sliceEnd =
					slice.timelineTimestamp + slice.sourceDurationInSeconds;
				const channels = planar.map((_, channel) =>
					buffer.getChannelData(Math.min(channel, buffer.numberOfChannels - 1)),
				);
				while (index < count) {
					const time =
						from + ((index / count) * length * window.playbackRate) / fps;
					if (time >= sliceEnd) break;
					const sample =
						(time - slice.timelineTimestamp + slice.sourceOffsetInSeconds) *
						buffer.sampleRate;
					if (
						sample >= 0 &&
						sample < buffer.length &&
						time >= slice.timelineTimestamp - 0.5 / buffer.sampleRate
					) {
						const left = Math.floor(sample);
						const right = Math.min(buffer.length - 1, left + 1);
						for (let channel = 0; channel < numberOfChannels; channel++) {
							const data = channels[channel];
							planar[channel][index] =
								data[left] + (data[right] - data[left]) * (sample - left);
						}
					}

					index++;
				}

				if (index < count) next = await iterator.next();
			}

			if (signal.aborted) return;
			read = end;
			const audio = shifter
				? shifter.append(planar, window.toneFrequency * globalPitch)
				: planar;
			if (audio[0].length > 0) {
				yield makeAudioBufferSlice({
					audio,
					timelineTimestamp: start + written / sampleRate,
					sampleRate,
				});
				written += audio[0].length;
			}
		}

		if (shifter && !signal.aborted) {
			const audio = shifter.finalize();
			if (audio[0].length > 0) {
				yield makeAudioBufferSlice({
					audio,
					timelineTimestamp: start + written / sampleRate,
					sampleRate,
				});
			}
		}
	} finally {
		await iterator.return();
	}
}
