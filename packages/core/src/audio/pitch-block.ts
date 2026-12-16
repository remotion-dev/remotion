import {
	StreamingPitchShifter,
	type PitchChange,
} from './streaming-pitch-shifter.js';

// Align overlap-add windows with the composition clock, independently of
// how it was divided between renderers. Keep enough lookahead after the
// crossfade for the WSOLA search and its analysis window.
const PITCH_CROSSFADE_SECONDS = 0.01;

const getPitchBlock = (frame: number, fps: number) => {
	// Even at 0.01×, a second gives the overlap search 480 source samples
	// at 48 kHz when preserving pitch.
	const size = Math.ceil(fps);
	const start = Math.floor(frame / size) * size;
	const end = start + size;
	return {start, end, through: end + Math.ceil(fps * 0.05)};
};

// [first, last] is the requested range including AAC padding.
// [from, to) is the audio required to shift pitch at those boundaries.
export const getPitchedAudioRange = ({
	first,
	last,
	fps,
	durationInFrames,
}: {
	first: number;
	last: number;
	fps: number;
	durationInFrames: number;
}) => {
	if (first === 0 && last >= durationInFrames - 1) {
		return null;
	}

	const block = getPitchBlock(first, fps);
	const from =
		first - block.start < Math.ceil(fps * PITCH_CROSSFADE_SECONDS)
			? getPitchBlock(Math.max(0, block.start - 1), fps).start
			: block.start;
	const to = Math.max(
		last + 1,
		Math.min(durationInFrames, getPitchBlock(last, fps).through),
	);
	return {first, last, from, to};
};

export type PitchedAudioRange = ReturnType<typeof getPitchedAudioRange>;

type PitchFrame = {
	frame: number;
	start: number;
	length: number;
	toneFrequency: number;
	changes: readonly PitchChange[] | null;
	pcm: Int16Array | number[];
};

// Server workers deliver frames out of order. A client renderer supplies them
// as it goes. Both feed the same ordered PCM here, retaining at most one block
// and its lookahead, so a partial export uses precisely the full render's phase.
export const createPitchCurveShifter = <T>({
	fps,
	sampleRate,
	onBlock,
}: {
	fps: number;
	sampleRate: number;
	onBlock: (data: Int16Array, frames: (PitchFrame & T)[]) => void;
}) => {
	const pending: (PitchFrame & T)[] = [];
	const fade = Math.round(sampleRate * PITCH_CROSSFADE_SECONDS);
	let overlap: Float32Array[] | null = null;

	const shiftBlock = () => {
		const {end} = getPitchBlock(pending[0].frame, fps);
		let count = 0;
		let length = 0;
		let writeLength = 0;
		for (const frame of pending) {
			length += frame.length;
			if (frame.frame < end) {
				writeLength = length;
				count++;
			}
		}

		const shifter = new StreamingPitchShifter({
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

		for (const {length: frameLength, pcm, toneFrequency, changes} of pending) {
			const channels = [
				new Float32Array(frameLength),
				new Float32Array(frameLength),
			];
			for (let sample = 0; sample < frameLength; sample++) {
				channels[0][sample] = pcm[sample * 2] / 32768;
				channels[1][sample] = pcm[sample * 2 + 1] / 32768;
			}

			append(shifter.append(channels, toneFrequency, changes));
		}

		append(shifter.finalize());
		// Mix the two solutions over one hop, without bridging silent gaps.
		const data = new Int16Array(writeLength * 2);
		for (let sample = 0; sample < writeLength; sample++) {
			const weight =
				overlap && sample < overlap[0].length
					? 0.5 +
						0.5 * Math.cos((Math.PI * (sample + 1)) / (overlap[0].length + 1))
					: 0;
			for (let channel = 0; channel < 2; channel++) {
				const value =
					shifted[channel][sample] * (1 - weight) +
					(weight && overlap ? overlap[channel][sample] * weight : 0);
				data[sample * 2 + channel] = Math.max(
					-32768,
					Math.min(32767, value * 32768),
				);
			}
		}

		onBlock(data, pending.splice(0, count));
		overlap =
			length > writeLength
				? shifted.map((channel) =>
						channel.slice(writeLength, writeLength + fade),
					)
				: null;
	};

	const flush = () => {
		while (pending.length > 0) shiftBlock();
		overlap = null;
	};

	return {
		append(frame: PitchFrame & T) {
			const previous = pending[pending.length - 1];
			const gap =
				previous !== undefined &&
				previous.start + previous.length !== frame.start;
			if (gap) flush();
			pending.push(frame);
			if (frame.frame + 1 < getPitchBlock(pending[0].frame, fps).through) {
				return gap;
			}

			shiftBlock();
			return true;
		},
		flush,
	};
};
