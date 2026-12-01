import type {AudioBufferSlice} from '../make-iterator-with-priming';

export type AudioPadding = {beforeInSeconds: number; afterInSeconds: number};
export type AudioPreviewSlice = AudioBufferSlice & {
	padding: AudioPadding | null;
};

const FILTER_TAIL_FRAMES = 32;

export async function* padAudioForResampling({
	iterator,
	playbackRate,
	outputSampleRate,
}: {
	iterator: AsyncGenerator<AudioBufferSlice, void, unknown>;
	playbackRate: number;
	outputSampleRate: number;
}): AsyncGenerator<AudioPreviewSlice, void, unknown> {
	let pending: AudioBufferSlice | null = null;
	let leadingFrames = 0;

	const pad = (
		slice: AudioBufferSlice,
		prefixFrames: number,
		trailingFrames: number,
	): AudioPreviewSlice => {
		if (prefixFrames === 0 && trailingFrames === 0) {
			return {...slice, padding: null};
		}

		const {buffer} = slice.buffer;
		const {sampleRate, numberOfChannels, length} = buffer;
		const padded = new AudioBuffer({
			sampleRate,
			numberOfChannels,
			length: prefixFrames + length + trailingFrames,
		});
		for (let channel = 0; channel < numberOfChannels; channel++) {
			padded.copyToChannel(
				buffer.getChannelData(channel),
				channel,
				prefixFrames,
			);
		}

		return {
			...slice,
			buffer: {...slice.buffer, buffer: padded},
			padding: {
				beforeInSeconds: prefixFrames / sampleRate,
				afterInSeconds: trailingFrames / sampleRate,
			},
		};
	};

	try {
		for await (const slice of iterator) {
			const next = slice.buffer.buffer;
			if (pending) {
				const current = pending;
				pending = null;
				const {length, sampleRate, numberOfChannels} = current.buffer.buffer;
				const gap =
					slice.timelineTimestamp -
					(current.timelineTimestamp + current.sourceDurationInSeconds);
				const adjacent =
					sampleRate === next.sampleRate &&
					numberOfChannels === next.numberOfChannels &&
					slice.sourceOffsetInSeconds === 0 &&
					Math.round(
						(slice.buffer.timestamp - current.buffer.timestamp) * sampleRate,
					) === length &&
					Math.abs(gap) < 0.5 / sampleRate;
				// Give the native resampler time to emit its filter tail. Adjacent
				// nodes overlap in silence, so each source sample contributes once.
				const sourceFramesPerOutputFrame =
					(playbackRate * sampleRate) / outputSampleRate;
				const filterTail = Math.ceil(
					FILTER_TAIL_FRAMES * Math.max(1, sourceFramesPerOutputFrame),
				);
				const nextFrames = Math.floor(
					slice.sourceDurationInSeconds * sampleRate,
				);
				const trailingFrames = adjacent ? Math.min(filterTail, nextFrames) : 0;
				yield pad(current, leadingFrames, trailingFrames);
				// Start the incoming node before the seam so its first sample can
				// contribute to interpolation on the preceding output frame.
				leadingFrames = adjacent
					? Math.min(
							2,
							Math.floor(current.sourceDurationInSeconds * sampleRate),
						)
					: 0;
			}

			if (playbackRate === 1 && next.sampleRate === outputSampleRate) {
				yield {...slice, padding: null};
			} else {
				pending = slice;
			}
		}
	} catch (error) {
		if (pending) yield pad(pending, leadingFrames, 0);
		throw error;
	}

	if (pending) yield pad(pending, leadingFrames, 0);
}
