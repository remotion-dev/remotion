import {
	AdtsOutputFormat,
	NullTarget,
	EncodedAudioPacketSource,
	AudioSampleSource,
	type Quality,
	type EncodedPacket,
} from 'mediabunny';
import {makeOutputWithCleanup} from './mediabunny-cleanups';

export const createMp4AacTrack = ({
	sampleRate,
	bitrate,
	sampleCount,
}: {
	sampleRate: number;
	bitrate: number | Quality;
	sampleCount: number;
}) => {
	// AAC encoders flush whole packets. Route the encoded packets to the MP4
	// ourselves so padding cannot extend the presentation past the last sample.
	// The encoder needs an Output to run. Its ADTS bytes are discarded.
	const packets = new EncodedAudioPacketSource('aac');
	const encoder = makeOutputWithCleanup({
		format: new AdtsOutputFormat(),
		target: new NullTarget(),
	});
	const pending: {
		packet: EncodedPacket;
		meta: EncodedAudioChunkMetadata | undefined;
	}[] = [];
	const source = new AudioSampleSource({
		codec: 'aac',
		bitrate,
		onEncodedPacket: (packet, meta) => {
			pending.push({packet, meta});
		},
	});
	encoder.output.addAudioTrack(source);

	// onEncodedPacket is synchronous. Drain between audio adds and after flush
	// so the destination can apply backpressure and propagate write errors.
	const drain = async () => {
		for (const {packet, meta} of pending) {
			// Keep negative timestamps for the MP4 edit list (encoder priming).
			const remaining = sampleCount - Math.round(packet.timestamp * sampleRate);
			if (remaining <= 0) continue;
			const duration = remaining / sampleRate;
			await packets.add(
				packet.duration > duration ? packet.clone({duration}) : packet,
				meta,
			);
		}

		pending.length = 0;
	};

	return {
		packets,
		source,
		drain,
		start: () => encoder.output.start(),
		finish: async () => {
			await encoder.output.finalize();
			await drain();
			packets.close();
		},
		[Symbol.asyncDispose]: encoder[Symbol.asyncDispose],
	};
};
