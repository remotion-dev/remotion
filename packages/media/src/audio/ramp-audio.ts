import {NoReactInternals} from 'remotion/no-react';
import type {AudioBufferSlice} from '../make-iterator-with-priming';
import type {MediaTiming} from '../media-timing';
import {makeAudioBufferSlice} from './pitch-shift';

// The next decoded slice may start partway through a resampled window.
// Stop at its exact source timestamp and resume at the next output sample.
const writeResampledSlice = ({
	slice,
	planar,
	index,
	silence,
	from,
	secondsPerSample,
}: {
	slice: AudioBufferSlice;
	planar: Float32Array[];
	index: number;
	silence: number;
	from: number;
	secondsPerSample: number;
}) => {
	const {buffer} = slice.buffer;
	const sliceEnd = slice.timelineTimestamp + slice.sourceDurationInSeconds;
	const channels = planar.map((_, channel) =>
		buffer.getChannelData(Math.min(channel, buffer.numberOfChannels - 1)),
	);
	for (let i = index; i < planar[0].length; i++) {
		const time = from + (i - silence) * secondsPerSample;
		if (time >= sliceEnd) return i;
		const sample =
			(time - slice.timelineTimestamp + slice.sourceOffsetInSeconds) *
			buffer.sampleRate;
		if (
			sample < 0 ||
			sample >= buffer.length ||
			time < slice.timelineTimestamp - 0.5 / buffer.sampleRate
		)
			continue;
		const left = Math.floor(sample);
		const right = Math.min(buffer.length - 1, left + 1);
		for (let channel = 0; channel < planar.length; channel++) {
			const data = channels[channel];
			planar[channel][i] =
				data[left] + (data[right] - data[left]) * (sample - left);
		}
	}

	return planar[0].length;
};

// Decode sequentially, but queue audio in composition seconds. The decoder's
// continuous timestamps cross loop boundaries. A seek starts a new iterator
// whose first sample is anchored to the same source position as the video.
export async function* rampAudioIterator({
	signal,
	openSource,
	trimStart,
	getTiming,
	start,
	sourceStart,
	mediaDuration,
	globalPitch,
}: {
	signal: AbortSignal;
	openSource: (
		start: number,
	) => AsyncGenerator<AudioBufferSlice, void, unknown>;
	trimStart: number;
	getTiming: () => MediaTiming | null;
	start: number;
	sourceStart: number;
	mediaDuration: number;
	globalPitch: number;
}): AsyncGenerator<AudioBufferSlice, void, unknown> {
	let iterator = openSource(sourceStart);
	try {
		let next = await iterator.next();
		const initial = getTiming();
		if (next.done || !initial || signal.aborted) return;
		const {numberOfChannels, sampleRate} = next.value.buffer.buffer;
		const {fps} = initial;
		const firstFrame = start * fps;
		let sourceOrigin: number | null = null;
		let shifter: InstanceType<
			typeof NoReactInternals.StreamingPitchShifter
		> | null = null;
		let written = 0;
		let read = 0;
		for (let frame = firstFrame; !signal.aborted && !next.done; frame++) {
			const timing = getTiming();
			if (!timing) return;
			const length = Math.min(1, timing.durationInFrames - frame);
			if (length <= 0) break;

			const windows = timing.getWindows({
				output: frame,
				length,
				duration: mediaDuration,
				includeAudio: true,
			});
			for (const window of windows) {
				if (sourceOrigin === null) {
					sourceOrigin = sourceStart - window.position / fps;
					if (
						timing.dynamicPitch ||
						globalPitch !== 1 ||
						window.toneFrequency !== 1
					) {
						shifter = new NoReactInternals.StreamingPitchShifter({
							numberOfChannels,
							sampleRate,
						});
					}
				}

				if (window.restart) {
					sourceOrigin =
						trimStart + (window.sourceFrame - window.position) / fps;
				}

				const from: number = sourceOrigin + window.position / fps;
				const first = Math.round(
					((frame + window.start - firstFrame) * sampleRate) / fps,
				);
				const end = Math.round(
					((frame + window.start + window.length - firstFrame) * sampleRate) /
						fps,
				);
				const count = end - read;
				if (count <= 0) continue;
				if (window.restart) {
					// An enclosing Sequence restarted in this frame. Its source
					// jumps back even when this media has no loop of its own.
					await iterator.return();
					if (signal.aborted) return;
					iterator = openSource(from);
					next = await iterator.next();
				}

				const silence = Math.max(0, first - read);
				const planar = Array.from(
					{length: numberOfChannels},
					() => new Float32Array(count),
				);
				let index = silence;
				while (index < count && !next.done && !signal.aborted) {
					index = writeResampledSlice({
						slice: next.value,
						planar,
						index,
						silence,
						from,
						secondsPerSample:
							(window.length * window.playbackRate) / ((count - silence) * fps),
					});
					if (index < count) next = await iterator.next();
				}

				if (signal.aborted) return;
				read = end;
				const audio = shifter
					? shifter.append(planar, window.toneFrequency * globalPitch, null)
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
