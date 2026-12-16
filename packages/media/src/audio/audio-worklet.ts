import {Internals} from 'remotion';

const processorName = 'remotion-media-audio';

// Keep the module self-contained across bundlers. AudioWorkletGlobalScope
// has its own globals and cannot access the page's imports.
const processor = `
const getChannel = (channels, index) =>
	channels[channels.length === 1 && index < 2 ? 0 : index];

registerProcessor('${processorName}', class extends AudioWorkletProcessor {
	constructor({processorOptions, outputChannelCount}) {
		super();
		const scale = sampleRate / processorOptions.playbackRate;
		const origin = processorOptions.startFromSecond;
		this.previous = new Float32Array(outputChannelCount[0]);
		this.previousUntil = -Infinity;
		this.queue = [];
		this.index = 0;
		this.startFrame = null;
		this.disposed = false;
		this.lastReport = 0;
		this.port.onmessage = ({data}) => {
			if (data.type === 'chunk') {
				data.fromFrame = (data.timestamp - origin) * scale;
				data.untilFrame = (data.until - origin) * scale;
				data.step = data.sampleRate / scale;
				this.queue.push(data);
			} else if (data.type === 'anchor') {
				this.startFrame = data.startFrame;
				this.revision = data.revision;
				this.index = 0;
			} else if (data.type === 'release') {
				let count = 0;
				while (count < this.queue.length && this.queue[count].until <= data.until) count++;
				this.queue.splice(0, count);
				this.index = Math.max(0, this.index - count);
			} else if (data.type === 'flush') {
				this.port.postMessage('ready');
			} else if (data.type === 'dispose') {
				this.disposed = true;
				this.queue.length = 0;
				this.port.close();
			}
		};
	}

	process(inputs, outputs) {
		if (this.disposed) return false;
		if (this.startFrame === null || this.index === this.queue.length) return true;

		const output = outputs[0];
		const frames = output[0].length;
		const initial = this.index;
		// Derive every sample from the same context frame. Rounding or
		// restarting a fractional position per packet would introduce clicks.
		const origin = this.startFrame - currentFrame;
		while (this.index < this.queue.length) {
			const chunk = this.queue[this.index];
			const from = origin + chunk.fromFrame;
			const start = Math.max(0, Math.ceil(from - 1e-6));
			if (start >= frames) break;
			const end = Math.ceil(origin + chunk.untilFrame - 1e-6);
			const stop = Math.min(frames, end);
			// A speed change can split a single source sample across two
			// windows. Look through any repeated left samples to its right.
			let nextIndex = this.index + 1;
			const overlap = this.queue[nextIndex]?.overlap;
			while (this.queue[nextIndex]?.overlap && this.queue[nextIndex].channels[0].length === 1) {
				nextIndex++;
			}
			const next = this.queue[nextIndex];
			const adjacent = next &&
				Math.abs(next.timestamp - this.queue[nextIndex - 1].until) * chunk.sampleRate < 0.5;
			for (let c = 0; c < output.length; c++) {
				const samples = getChannel(chunk.channels, c);
				if (!samples || !samples.length) continue;
				const last = samples.length - 1;
				// Interpolate through packet boundaries and loop wraps. At the
				// end of the stream, match AudioBufferSourceNode's final slope.
				const following = adjacent && getChannel(next.channels, c);
				let right;
				if (following && following.length) {
					right = next.overlap ? following[1]
						: following[0] + ((following[1] ?? following[0]) - following[0]) * next.offset;
				} else {
					// Even a one-sample tail can span several output frames.
					const contiguous = Math.abs(chunk.timestamp - this.previousUntil) * chunk.sampleRate < 0.5;
					const previous = last > 0 ? samples[last - 1]
						: contiguous ? this.previous[c] : samples[last];
					right = 2 * samples[last] - previous;
				}
				for (let i = start; i < stop; i++) {
					const position = Math.max(0, (i - from) * chunk.step + chunk.offset);
					const left = Math.floor(position);
					if (left > last) break;
					const a = samples[left];
					const b = left === last ? right : samples[left + 1];
					output[c][i] = a + (b - a) * (position - left);
				}

				if (end <= frames && (!overlap || last > 0)) {
					this.previous[c] = samples[overlap ? last - 1 : last];
				}
			}

			if (end > frames) break;
			this.previousUntil = chunk.until;
			this.index++;
		}

		if (this.index !== initial &&
			(this.index === this.queue.length || currentFrame - this.lastReport >= sampleRate / 8)) {
			this.lastReport = currentFrame;
			this.port.postMessage({revision: this.revision, until: this.queue[this.index - 1].until});
		}
		return true;
	}
});
`;

export const loadAudioWorklet = (context: BaseAudioContext) => {
	const modules = Internals.mediaAudioWorkletModules;
	const existing = modules.get(context);
	if (existing) return existing;

	if (!context.audioWorklet) {
		throw new Error(
			'AudioWorklet is unavailable. Preview audio requires a secure context (HTTPS or localhost).',
		);
	}

	const url = URL.createObjectURL(
		new Blob([processor], {type: 'application/javascript'}),
	);
	const loading = Promise.resolve()
		.then(() => context.audioWorklet.addModule(url))
		.catch((error) => {
			modules.delete(context);
			throw new Error(
				`Could not load the audio worklet. If your page uses a Content Security Policy, check whether script-src-elem (or script-src) permits blob: URLs. ${error}`,
				{cause: error},
			);
		})
		.finally(() => URL.revokeObjectURL(url));
	modules.set(context, loading);
	return loading;
};

export const createAudioWorklet = ({
	gainNode,
	playbackRate,
	startFromSecond,
	numberOfChannels,
}: {
	gainNode: GainNode;
	playbackRate: number;
	startFromSecond: number;
	numberOfChannels: number;
}) => {
	const node = new AudioWorkletNode(gainNode.context, processorName, {
		numberOfInputs: 0,
		numberOfOutputs: 1,
		outputChannelCount: [Math.max(2, numberOfChannels)],
		processorOptions: {playbackRate, startFromSecond},
	});
	node.connect(gainNode);
	return node;
};
