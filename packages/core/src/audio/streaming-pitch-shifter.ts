// The pitch-shifting algorithm is adapted from Vanilagy's WSOLA audio
// stretcher: https://gist.github.com/Vanilagy/05f7901f4c4398356657e3a86c7aee05
const REFERENCE_SAMPLE_RATE = 48_000;
const REFERENCE_HOP_SIZE = 512;
const SILENCE_LEVEL = 1 / 32768;

type PlanarAudio = Float32Array[];

export type PitchChange = {
	readonly sample: number;
	readonly toneFrequency: number;
};

const makePlanarAudio = (numberOfChannels: number, length: number) => {
	return new Array(numberOfChannels)
		.fill(null)
		.map(() => new Float32Array(length));
};

const ensurePlanarCapacity = ({
	buffers,
	requiredLength,
}: {
	buffers: PlanarAudio;
	requiredLength: number;
}) => {
	if (buffers[0].length >= requiredLength) {
		return buffers;
	}

	let newLength = buffers[0].length;
	while (newLength < requiredLength) {
		newLength *= 2;
	}

	return buffers.map((buffer) => {
		const expanded = new Float32Array(newLength);
		expanded.set(buffer);
		return expanded;
	});
};

type PitchSegment = {
	input: number;
	resampled: number;
	pitch: number;
	next: PitchSegment | null;
};

// Change the pitch before stretching back to the original duration. When a
// ramp is compensated with 1 / playbackRate, adjacent windows now have the
// same pitch when the overlap search compares them.
class PitchResampler {
	private tail: PitchSegment = {input: 0, resampled: 0, pitch: 1, next: null};
	private analysis = this.tail;
	private resampling = this.tail;
	public inputLength = 0;
	private source: PlanarAudio;
	private sourceStart = 0;
	private consumed = 0;
	private windowStart = 0;
	private windowEnd = 0;
	public readonly samples: PlanarAudio;

	public constructor(numberOfChannels: number, windowSize: number) {
		this.source = makePlanarAudio(numberOfChannels, windowSize);
		this.samples = makePlanarAudio(numberOfChannels, windowSize);
	}

	private addSegment(length: number, pitch: number) {
		if (!Number.isFinite(pitch) || pitch <= 0) {
			throw new Error(`Expected a positive pitch multiplier, got ${pitch}.`);
		}

		if (this.tail.pitch !== pitch) {
			this.tail.next = {
				input: this.inputLength,
				resampled: this.resampledLength(0),
				pitch,
				next: null,
			};
			this.tail = this.tail.next;
		}

		this.inputLength += length;
	}

	public append(
		audio: PlanarAudio,
		toneFrequency: number,
		changes: readonly PitchChange[] | null,
	) {
		const {length} = audio[0];
		const retained = this.inputLength - this.sourceStart - this.consumed;
		this.source = ensurePlanarCapacity({
			buffers: this.source,
			requiredLength: retained + length,
		});
		for (let channel = 0; channel < audio.length; channel++) {
			this.source[channel].copyWithin(
				0,
				this.consumed,
				this.consumed + retained,
			);
			this.source[channel].set(audio[channel], retained);
		}

		this.sourceStart += this.consumed;
		this.consumed = 0;
		let start = 0;
		let pitch = toneFrequency;
		if (changes) {
			for (const change of changes) {
				if (change.sample >= length) break;
				if (change.sample > start)
					this.addSegment(change.sample - start, pitch);
				start = change.sample;
				pitch = change.toneFrequency;
			}
		}

		this.addSegment(length - start, pitch);
	}

	public resampledLength(lookahead: number) {
		const {input, resampled, pitch} = this.tail;
		return resampled + (this.inputLength - input - lookahead) / pitch;
	}

	// The overlap search reads the curve on the original clock. The resampler
	// advances on the pitch-adjusted clock and can cross a change first.
	public resampledAt(position: number) {
		while (this.analysis.next && position >= this.analysis.next.input) {
			this.analysis = this.analysis.next;
		}

		const {input, resampled, pitch} = this.analysis;
		return resampled + (position - input) / pitch;
	}

	// Only generate the samples the search can visit. At low pitch a single
	// input frame could otherwise expand to millions of intermediate samples.
	public read(start: number, end: number) {
		const retained = Math.max(0, this.windowEnd - start);
		for (const channel of this.samples) {
			channel.copyWithin(
				0,
				start - this.windowStart,
				start - this.windowStart + retained,
			);
		}

		const last = this.inputLength - this.sourceStart - 1;
		for (let offset = retained; offset < end - start; offset++) {
			const i = start + offset;
			while (this.resampling.next && i >= this.resampling.next.resampled) {
				this.resampling = this.resampling.next;
			}

			const {input, resampled, pitch} = this.resampling;
			const position = input + (i - resampled) * pitch - this.sourceStart;
			const left = Math.min(Math.floor(position), last);
			const right = Math.min(left + 1, last);
			const fraction = position - left;
			for (let channel = 0; channel < this.samples.length; channel++) {
				const data = this.source[channel];
				this.samples[channel][offset] =
					data[left] + (data[right] - data[left]) * fraction;
			}

			this.consumed = left;
		}

		this.windowStart = start;
		this.windowEnd = Math.max(this.windowEnd, end);
	}
}

// A streaming implementation of Waveform Similarity Overlap-Add. It changes
// duration while retaining the pitch of the resampled audio.
export class StreamingPitchShifter {
	private readonly numberOfChannels: number;
	private readonly resampler: PitchResampler;
	private hopSize: number;
	private windowSize: number;
	private readonly searchRadius: number;
	private readonly input: PlanarAudio;
	private output: PlanarAudio;
	private outputLength = 0;
	private synthesisPosition = 0;
	private initialized = false;
	private finalized = false;
	private totalOutputFrames = 0;

	public constructor({
		numberOfChannels,
		sampleRate,
	}: {
		numberOfChannels: number;
		sampleRate: number;
	}) {
		this.numberOfChannels = numberOfChannels;
		this.hopSize = Math.max(
			32,
			Math.round((REFERENCE_HOP_SIZE * sampleRate) / REFERENCE_SAMPLE_RATE),
		);
		this.windowSize = this.hopSize * 2;
		this.searchRadius = this.hopSize;
		// A fractional center rounds the two search limits outwards.
		this.resampler = new PitchResampler(
			numberOfChannels,
			this.windowSize + 2 * this.searchRadius + 1,
		);
		this.input = this.resampler.samples;
		this.output = makePlanarAudio(numberOfChannels, this.windowSize);
	}

	public append(
		audio: PlanarAudio,
		toneFrequency: number,
		changes: readonly PitchChange[] | null,
	) {
		if (this.finalized) {
			throw new Error(
				'Cannot append audio after the pitch shifter was finalized.',
			);
		}

		if (!audio[0].length) return makePlanarAudio(audio.length, 0);
		this.resampler.append(audio, toneFrequency, changes);
		this.process(false);

		return this.drainFinalizedOutput();
	}

	private findBestAnalysisPosition({
		expectedPosition,
		maximum,
		overlap,
		nextSynthesisPosition,
	}: {
		expectedPosition: number;
		maximum: number;
		overlap: number;
		nextSynthesisPosition: number;
	}) {
		const nearest = Math.round(expectedPosition);
		let bestPosition = nearest;
		// Include the nominal position in the coarse search, then compare
		// adjacent candidates at full resolution using a fresh score.
		for (const coarse of [true, false]) {
			const step = coarse ? 4 : 1;
			const stride = coarse ? 2 : 1;
			const start = coarse ? nearest % step : Math.max(0, bestPosition - 4);
			const end = coarse ? maximum : Math.min(maximum, bestPosition + 4);
			let bestDistance = Infinity;
			for (let candidate = start; candidate <= end; candidate += step) {
				let dotProduct = 0;
				let previousEnergy = 0;
				let candidateEnergy = 0;

				for (let channel = 0; channel < this.numberOfChannels; channel++) {
					const previous = this.output[channel];
					const incoming = this.input[channel];
					for (let frame = 0; frame < overlap; frame += stride) {
						const previousValue = previous[nextSynthesisPosition + frame];
						const candidateValue = incoming[candidate + frame];
						dotProduct += previousValue * candidateValue;
						previousEnergy += previousValue * previousValue;
						candidateEnergy += candidateValue * candidateValue;
					}
				}

				// Minimize squared distance between normalized waveforms and
				// penalize displacement relative to the search range. A match
				// a few periods away can otherwise shift a pitch change in time.
				const correlation =
					dotProduct /
					(Math.sqrt(previousEnergy * candidateEnergy) || Number.EPSILON);
				const displacement =
					(candidate - expectedPosition) / (2 * this.searchRadius);
				const distance = 2 - 2 * correlation + displacement ** 2;
				if (distance < bestDistance) {
					bestDistance = distance;
					bestPosition = candidate;
				}
			}
		}

		return bestPosition;
	}

	private process(final: boolean) {
		// Interpolation needs the next input sample. Only the final read
		// may extend the last sample to the end of the stream.
		const available = Math.ceil(this.resampler.resampledLength(final ? 0 : 1));
		if (!this.initialized) {
			if (!final && available < this.windowSize + this.searchRadius) {
				return;
			}

			this.resampler.read(0, this.windowSize);
			for (let channel = 0; channel < this.numberOfChannels; channel++) {
				this.output[channel].set(
					this.input[channel].subarray(0, this.windowSize),
				);
			}

			this.outputLength = this.windowSize;
			this.initialized = true;
		}

		while (true) {
			const nextWindow =
				this.totalOutputFrames + this.synthesisPosition + this.hopSize;
			if (nextWindow >= this.resampler.inputLength) break;
			const remaining = this.resampler.inputLength - nextWindow;
			if (!final && remaining < this.windowSize) break;

			// The final window only needs to cover the remaining samples.
			const size = Math.min(this.windowSize, remaining);
			const overlap = Math.min(this.hopSize, size);
			// Align the centers of the windows on the two clocks to keep
			// changes in pitch on time even on a steep ramp.
			const center = size / 2;
			const position = this.resampler.resampledAt(nextWindow + center) - center;
			if (!final && position + this.searchRadius + size > available) break;

			const expected = Math.max(0, Math.min(position, available - size));
			const start = Math.max(0, Math.floor(expected - this.searchRadius));
			const end = Math.min(
				available,
				Math.ceil(expected + this.searchRadius) + size,
			);
			this.resampler.read(start, end);

			const nextSynthesisPosition = this.synthesisPosition + this.hopSize;
			this.output = ensurePlanarCapacity({
				buffers: this.output,
				requiredLength: nextSynthesisPosition + size,
			});
			const bestPosition = this.findBestAnalysisPosition({
				expectedPosition: expected - start,
				maximum: end - start - size,
				overlap,
				nextSynthesisPosition,
			});

			let outgoingPeak = 0;
			let incomingPeak = 0;
			for (let channel = 0; channel < this.numberOfChannels; channel++) {
				for (let frame = 0; frame < overlap; frame++) {
					outgoingPeak = Math.max(
						outgoingPeak,
						Math.abs(this.output[channel][nextSynthesisPosition + frame]),
					);
					incomingPeak = Math.max(
						incomingPeak,
						Math.abs(this.input[channel][bestPosition + frame]),
					);
				}
			}

			// A full overlap can swallow a short sound when the other side is
			// silent. Keep only a short fade at the splice to avoid a click.
			const outgoingSilent = outgoingPeak <= SILENCE_LEVEL;
			const incomingSilent = incomingPeak <= SILENCE_LEVEL;
			const fadeLength =
				outgoingSilent || incomingSilent
					? Math.max(1, Math.round(overlap / 32))
					: overlap;
			const fadeStart =
				incomingSilent && !outgoingSilent ? overlap - fadeLength : 0;

			for (let channel = 0; channel < this.numberOfChannels; channel++) {
				for (let frame = 0; frame < overlap; frame++) {
					const fadePosition = Math.max(
						0,
						Math.min(1, (frame - fadeStart + 1) / (fadeLength + 1)),
					);
					const fadeIn = 0.5 - 0.5 * Math.cos(Math.PI * fadePosition);
					const outputIndex = nextSynthesisPosition + frame;
					this.output[channel][outputIndex] =
						this.output[channel][outputIndex] * (1 - fadeIn) +
						this.input[channel][bestPosition + frame] * fadeIn;
				}

				this.output[channel].set(
					this.input[channel].subarray(
						bestPosition + overlap,
						bestPosition + size,
					),
					nextSynthesisPosition + overlap,
				);
			}

			this.synthesisPosition = nextSynthesisPosition;
			this.outputLength = nextSynthesisPosition + size;
		}
	}

	private drainFinalizedOutput() {
		if (!this.initialized) {
			return makePlanarAudio(this.numberOfChannels, 0);
		}

		const finalizedLength = Math.min(
			this.resampler.inputLength - this.totalOutputFrames,
			this.synthesisPosition + this.hopSize,
		);
		const result = this.output.map((channel) =>
			channel.slice(0, finalizedLength),
		);
		this.totalOutputFrames += finalizedLength;

		for (let channel = 0; channel < this.numberOfChannels; channel++) {
			this.output[channel].copyWithin(0, finalizedLength, this.outputLength);
		}

		this.outputLength -= finalizedLength;
		this.synthesisPosition -= finalizedLength;

		return result;
	}

	public finalize() {
		if (this.finalized) {
			throw new Error('The pitch shifter has already been finalized.');
		}

		this.finalized = true;
		const available = Math.ceil(this.resampler.resampledLength(0));
		if (available === 0) return makePlanarAudio(this.numberOfChannels, 0);
		if (available === 1) {
			this.resampler.read(0, 1);
			return this.input.map((channel) =>
				new Float32Array(this.resampler.inputLength).fill(channel[0]),
			);
		}

		if (!this.initialized && available < this.windowSize + this.searchRadius) {
			// A clip exactly one window long leaves only one possible match.
			// Shorten the window but keep the search wide enough for low tones.
			this.hopSize = Math.max(1, Math.floor(available / 4));
			this.windowSize = this.hopSize * 2;
		}

		this.process(true);
		return this.drainFinalizedOutput();
	}
}
