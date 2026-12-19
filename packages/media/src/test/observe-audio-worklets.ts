import {onTestFinished, vi} from 'vitest';
import {loadAudioWorklet} from '../audio/audio-worklet';

type Stream = {
	context: BaseAudioContext;
	name: string;
	options: AudioWorkletNodeOptions;
	playbackRate: number;
	startFrames: number[];
	disposed: boolean;
};

type Chunk = {
	stream: Stream;
	message: {timestamp: number; until: number};
};

// Observe prebuffering while the Player is paused. postMessage transfers
// ownership, so read the samples before the browser detaches the buffer.
export const observeAudioWorklets = () => {
	const streams: Stream[] = [];
	const chunks: Chunk[] = [];
	const NativeWorklet = window.AudioWorkletNode;
	class ObservedWorklet extends NativeWorklet {
		constructor(...args: ConstructorParameters<typeof AudioWorkletNode>) {
			super(...args);
			const stream: Stream = {
				context: this.context,
				name: args[1],
				options: args[2]!,
				playbackRate: args[2]!.processorOptions.playbackRate,
				startFrames: [],
				disposed: false,
			};
			streams.push(stream);
			const post = this.port.postMessage.bind(this.port);
			this.port.postMessage = (message, ...rest) => {
				if (message.type === 'chunk') {
					chunks.push({stream, message: structuredClone(message)});
				} else if (message.type === 'anchor' && message.startFrame !== null) {
					stream.startFrames.push(message.startFrame);
				} else if (message.type === 'dispose') {
					stream.disposed = true;
				}

				Reflect.apply(post, this.port, [message, ...rest]);
			};
		}
	}

	vi.stubGlobal('AudioWorkletNode', ObservedWorklet);
	const restore = () => {
		vi.unstubAllGlobals();
	};

	// Render the paused stream on the real processor, including rate
	// changes, at a known clock origin without the Player's fade-in.
	const scheduledFrames = () => {
		if (chunks.length === 0) return 0;
		const {stream} = chunks[0];
		const seconds =
			chunks.at(-1)!.message.until -
			stream.options.processorOptions.startFromSecond;
		return Math.round(
			(seconds * stream.context.sampleRate) / stream.playbackRate,
		);
	};

	const renderSamples = async () => {
		const packets = chunks.slice();
		const {stream} = packets[0];
		const context = new OfflineAudioContext(
			1,
			scheduledFrames(),
			stream.context.sampleRate,
		);
		await loadAudioWorklet(context);
		const node = new NativeWorklet(context, stream.name, stream.options);
		node.connect(context.destination);
		node.port.postMessage({type: 'anchor', startFrame: 0, revision: 1});
		for (const packet of packets) {
			if (packet.stream !== stream) throw new Error('Expected a single stream');
			node.port.postMessage(packet.message);
		}

		await new Promise<void>((resolve) => {
			node.port.onmessage = ({data}) => {
				if (data === 'ready') resolve();
			};

			node.port.postMessage({type: 'flush'});
		});
		const output = await context.startRendering();
		node.port.close();
		node.disconnect();
		return output.getChannelData(0);
	};

	onTestFinished(restore);
	return {streams, chunks, restore, scheduledFrames, renderSamples};
};
