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
	stretched: number;
	factor: number;
	next: PitchSegment | null;
};

// The stretcher and the resampler read the same curve in different sample
// clocks. Either can reach a change first. Independent forward cursors let a
// segment go once both readers have passed it, even at fractional boundaries.
class PitchTimeline {
	private tail: PitchSegment = {input: 0, stretched: 0, factor: 1, next: null};
	private analysis = this.tail;
	private resampling = this.tail;
	public inputLength = 0;
	public stretchedLength = 0;

	public append(length: number, factor: number) {
		if (!Number.isFinite(factor) || factor <= 0) {
			throw new Error(`Expected a positive pitch multiplier, got ${factor}.`);
		}

		if (this.tail.factor !== factor) {
			this.tail.next = {
				input: this.inputLength,
				stretched: this.stretchedLength,
				factor,
				next: null,
			};
			this.tail = this.tail.next;
		}

		this.inputLength += length;
		this.stretchedLength += length * factor;
	}

	public inputAt(stretched: number) {
		while (this.analysis.next && stretched >= this.analysis.next.stretched) {
			this.analysis = this.analysis.next;
		}

		const {input, stretched: start, factor} = this.analysis;
		return input + (stretched - start) / factor;
	}

	public stretchedAt(input: number) {
		while (this.resampling.next && input >= this.resampling.next.input) {
			this.resampling = this.resampling.next;
		}

		const {input: start, stretched, factor} = this.resampling;
		return stretched + (input - start) * factor;
	}
}

// A streaming implementation of Waveform Similarity Overlap-Add. It changes
// duration while retaining pitch. Pitch shifting is achieved by following this
// stage with a resampler that restores the original duration.
class StreamingTimeStretcher {
	private readonly numberOfChannels: number;
	private readonly timeline: PitchTimeline;
	private hopSize: number;
	private windowSize: number;
	private searchRadius: number;
	private input: PlanarAudio;
	private inputLength = 0;
	private output: PlanarAudio;
	private outputLength = 0;
	private analysisPosition = 0;
	private synthesisPosition = 0;
	private initialized = false;
	private finalized = false;
	private totalInputFrames = 0;
	private totalOutputFrames = 0;

	public constructor({
		numberOfChannels,
		sampleRate,
		timeline,
	}: {
		numberOfChannels: number;
		sampleRate: number;
		timeline: PitchTimeline;
	}) {
		this.numberOfChannels = numberOfChannels;
		this.timeline = timeline;
		this.hopSize = Math.max(
			32,
			Math.round((REFERENCE_HOP_SIZE * sampleRate) / REFERENCE_SAMPLE_RATE),
		);
		this.windowSize = this.hopSize * 2;
		this.searchRadius = this.hopSize;
		this.input = makePlanarAudio(numberOfChannels, 65_536);
		this.output = makePlanarAudio(numberOfChannels, 65_536);
	}

	public append(audio: PlanarAudio) {
		if (this.finalized) {
			throw new Error(
				'Cannot append audio after the time stretcher was finalized.',
			);
		}

		const {length} = audio[0];
		this.input = ensurePlanarCapacity({
			buffers: this.input,
			requiredLength: this.inputLength + length,
		});

		for (let channel = 0; channel < this.numberOfChannels; channel++) {
			this.input[channel].set(audio[channel], this.inputLength);
		}

		this.inputLength += length;
		this.totalInputFrames += length;
		this.process(null);
		return this.drainFinalizedOutput();
	}

	private findBestAnalysisPosition({
		expectedPosition,
		nextSynthesisPosition,
	}: {
		expectedPosition: number;
		nextSynthesisPosition: number;
	}) {
		const minimum = Math.max(
			0,
			Math.floor(expectedPosition - this.searchRadius),
		);
		const maximum = Math.min(
			this.inputLength - this.windowSize,
			Math.ceil(expectedPosition + this.searchRadius),
		);

		let bestPosition = minimum;
		let bestCorrelation = -Infinity;

		for (let candidate = minimum; candidate <= maximum; candidate += 4) {
			let dotProduct = 0;
			let previousEnergy = 0;
			let candidateEnergy = 0;

			for (let channel = 0; channel < this.numberOfChannels; channel++) {
				const previous = this.output[channel];
				const incoming = this.input[channel];
				for (let frame = 0; frame < this.hopSize; frame += 2) {
					const previousValue = previous[nextSynthesisPosition + frame];
					const candidateValue = incoming[candidate + frame];
					dotProduct += previousValue * candidateValue;
					previousEnergy += previousValue * previousValue;
					candidateEnergy += candidateValue * candidateValue;
				}
			}

			const correlation =
				dotProduct /
				(Math.sqrt(previousEnergy * candidateEnergy) || Number.EPSILON);
			if (
				correlation > bestCorrelation ||
				(correlation === bestCorrelation &&
					Math.abs(candidate - expectedPosition) <
						Math.abs(bestPosition - expectedPosition))
			) {
				bestCorrelation = correlation;
				bestPosition = candidate;
			}
		}

		const fineMinimum = Math.max(minimum, bestPosition - 4);
		const fineMaximum = Math.min(maximum, bestPosition + 4);
		for (let candidate = fineMinimum; candidate <= fineMaximum; candidate++) {
			let dotProduct = 0;
			let previousEnergy = 0;
			let candidateEnergy = 0;

			for (let channel = 0; channel < this.numberOfChannels; channel++) {
				const previous = this.output[channel];
				const incoming = this.input[channel];
				for (let frame = 0; frame < this.hopSize; frame++) {
					const previousValue = previous[nextSynthesisPosition + frame];
					const candidateValue = incoming[candidate + frame];
					dotProduct += previousValue * candidateValue;
					previousEnergy += previousValue * previousValue;
					candidateEnergy += candidateValue * candidateValue;
				}
			}

			const correlation =
				dotProduct /
				(Math.sqrt(previousEnergy * candidateEnergy) || Number.EPSILON);
			if (
				correlation > bestCorrelation ||
				(correlation === bestCorrelation &&
					Math.abs(candidate - expectedPosition) <
						Math.abs(bestPosition - expectedPosition))
			) {
				bestCorrelation = correlation;
				bestPosition = candidate;
			}
		}

		return bestPosition;
	}

	private process(targetLength: number | null) {
		if (!this.initialized) {
			if (
				targetLength === null &&
				this.inputLength < this.windowSize + this.searchRadius
			) {
				return;
			}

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
			const expectedPosition =
				this.timeline.inputAt(nextWindow) -
				(this.totalInputFrames - this.inputLength);
			if (
				targetLength !== null
					? nextWindow >= targetLength
					: expectedPosition + this.searchRadius + this.windowSize >
						this.inputLength
			) {
				break;
			}

			const nextSynthesisPosition = this.synthesisPosition + this.hopSize;
			this.output = ensurePlanarCapacity({
				buffers: this.output,
				requiredLength: nextSynthesisPosition + this.windowSize,
			});
			const bestPosition = this.findBestAnalysisPosition({
				expectedPosition:
					targetLength !== null
						? Math.min(expectedPosition, this.inputLength - this.windowSize)
						: expectedPosition,
				nextSynthesisPosition,
			});

			let outgoingPeak = 0;
			let incomingPeak = 0;
			for (let channel = 0; channel < this.numberOfChannels; channel++) {
				for (let frame = 0; frame < this.hopSize; frame++) {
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
					? Math.max(1, Math.round(this.hopSize / 32))
					: this.hopSize;
			const fadeStart =
				incomingSilent && !outgoingSilent ? this.hopSize - fadeLength : 0;

			for (let channel = 0; channel < this.numberOfChannels; channel++) {
				for (let frame = 0; frame < this.hopSize; frame++) {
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
						bestPosition + this.hopSize,
						bestPosition + this.windowSize,
					),
					nextSynthesisPosition + this.hopSize,
				);
			}

			// Keep the analysis clock independent from the correlation correction.
			// Periodic signals can have equally good matches at an earlier period; if
			// the correction became the next clock position, the iterator could stop
			// making forward progress.
			this.analysisPosition = expectedPosition;
			this.synthesisPosition = nextSynthesisPosition;
			this.outputLength = nextSynthesisPosition + this.windowSize;
		}
	}

	private drainFinalizedOutput() {
		if (!this.initialized) {
			return makePlanarAudio(this.numberOfChannels, 0);
		}

		const finalizedLength = Math.max(0, this.synthesisPosition + this.hopSize);
		const result = this.output.map((channel) =>
			channel.slice(0, finalizedLength),
		);
		this.totalOutputFrames += finalizedLength;

		for (let channel = 0; channel < this.numberOfChannels; channel++) {
			this.output[channel].copyWithin(0, finalizedLength, this.outputLength);
		}

		this.outputLength -= finalizedLength;
		this.synthesisPosition -= finalizedLength;

		const inputFramesToDiscard = Math.max(
			0,
			Math.floor(this.analysisPosition) - this.searchRadius,
		);
		for (let channel = 0; channel < this.numberOfChannels; channel++) {
			this.input[channel].copyWithin(0, inputFramesToDiscard, this.inputLength);
		}

		this.inputLength -= inputFramesToDiscard;
		this.analysisPosition -= inputFramesToDiscard;
		return result;
	}

	public finalize() {
		if (this.finalized) {
			throw new Error('The time stretcher has already been finalized.');
		}

		this.finalized = true;
		if (this.totalInputFrames === 0)
			return makePlanarAudio(this.numberOfChannels, 0);
		const targetLength = Math.ceil(this.timeline.stretchedLength);
		if (this.inputLength < 2) {
			return this.input.map((channel) =>
				new Float32Array(targetLength).fill(channel[0]),
			);
		}

		if (!this.initialized && this.inputLength < this.windowSize) {
			// Leave real samples available for the overlap search on short clips.
			this.hopSize = Math.max(1, Math.floor(this.inputLength / 4));
			this.windowSize = this.hopSize * 2;
			this.searchRadius = this.hopSize;
		}

		// Finish the requested length using real analysis windows. Zero padding
		// here can become part of the signal, muting the tail of short clips.
		const remaining = Math.max(0, targetLength - this.totalOutputFrames);
		this.process(targetLength);
		return this.drainFinalizedOutput().map((channel) =>
			channel.subarray(0, remaining),
		);
	}
}

export class StreamingPitchShifter {
	private readonly timeline = new PitchTimeline();
	private readonly stretcher: StreamingTimeStretcher;
	private buffered: PlanarAudio;
	private bufferedFrom = 0;
	private written = 0;

	public constructor({
		numberOfChannels,
		sampleRate,
	}: {
		numberOfChannels: number;
		sampleRate: number;
	}) {
		this.stretcher = new StreamingTimeStretcher({
			numberOfChannels,
			sampleRate,
			timeline: this.timeline,
		});
		this.buffered = makePlanarAudio(numberOfChannels, 0);
	}

	public append(
		audio: PlanarAudio,
		toneFrequency: number,
		changes: readonly PitchChange[] | null,
	) {
		const {length} = audio[0];
		if (!length) return makePlanarAudio(audio.length, 0);
		let start = 0;
		let pitch = toneFrequency;
		if (changes) {
			for (const change of changes) {
				if (change.sample >= length) break;
				if (change.sample > start)
					this.timeline.append(change.sample - start, pitch);
				start = change.sample;
				pitch = change.toneFrequency;
			}
		}

		this.timeline.append(length - start, pitch);
		return this.resample(this.stretcher.append(audio), false);
	}

	private resample(stretched: PlanarAudio, final: boolean) {
		const length = this.buffered[0].length + stretched[0].length;
		const input = this.buffered.map((previous, channel) => {
			const data = new Float32Array(length);
			data.set(previous);
			data.set(stretched[channel], previous.length);
			return data;
		});

		const output = makePlanarAudio(
			input.length,
			this.timeline.inputLength - this.written,
		);
		let count = 0;
		let discard = 0;
		while (this.written < this.timeline.inputLength) {
			const position =
				this.timeline.stretchedAt(this.written) - this.bufferedFrom;
			const left = Math.floor(position);
			discard = Math.min(left, length);
			if (left + 1 >= length && !final) break;

			const fraction = position - left;
			for (let channel = 0; channel < input.length; channel++) {
				const a = input[channel][Math.min(left, length - 1)];
				const b = input[channel][Math.min(left + 1, length - 1)];
				output[channel][count] = a + (b - a) * fraction;
			}

			count++;
			this.written++;
		}

		this.buffered = input.map((channel) => channel.slice(discard));
		this.bufferedFrom += discard;
		return output.map((channel) => channel.subarray(0, count));
	}

	public finalize() {
		return this.resample(this.stretcher.finalize(), true);
	}
}
