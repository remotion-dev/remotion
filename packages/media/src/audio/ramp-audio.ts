import {NoReactInternals} from 'remotion/no-react';
import type {AudioBufferSlice} from '../make-iterator-with-priming';
import type {MediaTiming} from '../media-timing';
import {getAudioSampleRange} from './audio-sample-range';
import {makeAudioBufferSlice} from './pitch-shift';

// The next decoded slice may start partway through a resampled window.
// Stop at its exact source timestamp and resume at the next output sample.
const writeResampledSlice = ({
	slice,
	following,
	planar,
	index,
	silence,
	from,
	secondsPerSample,
}: {
	slice: AudioBufferSlice;
	following: AudioBufferSlice | null;
	planar: Float32Array[];
	index: number;
	silence: number;
	from: number;
	secondsPerSample: number;
}) => {
	const {buffer} = slice.buffer;
	const sliceEnd = slice.timelineTimestamp + slice.sourceDurationInSeconds;
	const {first, end, offset} = getAudioSampleRange(buffer, slice);
	const last = end - 1;
	const adjacent =
		following &&
		Math.abs(following.timelineTimestamp - sliceEnd) * buffer.sampleRate < 0.5
			? following.buffer.buffer
			: null;
	const range =
		adjacent && following ? getAudioSampleRange(adjacent, following) : null;
	let written = index;
	for (let channel = 0; channel < planar.length; channel++) {
		const data = buffer.getChannelData(
			Math.min(channel, buffer.numberOfChannels - 1),
		);
		let right = last > first ? 2 * data[last] - data[last - 1] : data[last];
		if (adjacent && range && range.first < range.end) {
			const samples = adjacent.getChannelData(
				Math.min(channel, adjacent.numberOfChannels - 1),
			);
			const a = samples[range.first];
			const b = samples[Math.min(range.first + 1, range.end - 1)];
			right = a + (b - a) * range.offset;
		}

		for (written = index; written < planar[0].length; written++) {
			const time = from + (written - silence) * secondsPerSample;
			if ((time - sliceEnd) * buffer.sampleRate >= -1e-6) break;
			const position = (time - slice.timelineTimestamp) * buffer.sampleRate;
			if (position < -1e-6) continue;
			const sample = first + offset + Math.max(0, position);
			const left = Math.floor(sample);
			if (left > last) continue;
			const b = left === last ? right : data[left + 1];
			planar[channel][written] =
				data[left] + (b - data[left]) * (sample - left);
		}
	}

	return written;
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
		let lookahead: IteratorResult<AudioBufferSlice, void> | null = null;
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

				const sourceFrom: number = sourceOrigin + window.position / fps;
				if (window.restart) {
					// An enclosing Sequence restarted in this frame. Its source
					// jumps back even when this media has no loop of its own.
					await iterator.return();
					if (signal.aborted) return;
					iterator = openSource(sourceFrom);
					lookahead = null;
					next = await iterator.next();
				}

				// Without a pitch transform, send the original PCM and exact
				// speed to the worklet. Converting to composition samples here
				// would resample twice when the device has a different rate.
				if (!shifter) {
					const rate = window.playbackRate;
					const sourceEnd = sourceFrom + (window.length * rate) / fps;
					while (!next.done && !signal.aborted) {
						const slice = next.value;
						const sliceStart = Math.max(sourceFrom, slice.timelineTimestamp);
						const until =
							slice.timelineTimestamp + slice.sourceDurationInSeconds;
						const duration = Math.min(sourceEnd, until) - sliceStart;
						if (duration * sampleRate > 1e-6) {
							yield {
								buffer: slice.buffer,
								timelineTimestamp:
									(frame + window.start) / fps +
									(sliceStart - sourceFrom) / rate,
								sourceOffsetInSeconds:
									slice.sourceOffsetInSeconds +
									(sliceStart - slice.timelineTimestamp),
								sourceDurationInSeconds: duration,
								window: {
									playbackRate: rate,
									continuation:
										(sliceStart - slice.timelineTimestamp) * sampleRate > 1e-6,
								},
							};
						}

						if (until >= sourceEnd) break;
						next = await iterator.next();
					}

					continue;
				}

				const first = Math.round(
					((frame + window.start - firstFrame) * sampleRate) / fps,
				);
				const end = Math.round(
					((frame + window.start + window.length - firstFrame) * sampleRate) /
						fps,
				);
				const count = end - read;
				if (count <= 0) continue;
				const silence = Math.max(0, first - read);
				const planar = Array.from(
					{length: numberOfChannels},
					() => new Float32Array(count),
				);
				// The output sample grid and the video frame grid need not align.
				// Keep the exact rate instead of stretching each rounded window.
				const secondsPerSample = window.playbackRate / sampleRate;
				const from =
					sourceFrom +
					((read + silence) / sampleRate -
						(frame + window.start - firstFrame) / fps) *
						window.playbackRate;
				const lastTime = from + (count - silence - 1) * secondsPerSample;
				let index = silence;
				while (index < count && !next.done && !signal.aborted) {
					// A fractional rate may need the first sample of the next
					// decoded packet before the output window crosses into it.
					const slice = next.value;
					const until = slice.timelineTimestamp + slice.sourceDurationInSeconds;
					if (
						!lookahead &&
						(until - lastTime) * slice.buffer.buffer.sampleRate < 1 - 1e-6
					) {
						lookahead = await iterator.next();
					}

					index = writeResampledSlice({
						slice,
						following: lookahead?.value ?? null,
						planar,
						index,
						silence,
						from,
						secondsPerSample,
					});
					if (index < count) {
						next = lookahead ?? (await iterator.next());
						lookahead = null;
					}
				}

				if (signal.aborted) return;
				read = end;
				const audio = shifter.append(
					planar,
					window.toneFrequency * globalPitch,
					null,
				);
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
