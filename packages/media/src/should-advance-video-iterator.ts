import type {EncodedPacketSink} from 'mediabunny';
import {
	hasFrameStarted,
	snapToTrackTimeResolution,
} from './helpers/has-frame-started';

export const shouldAdvanceVideoIterator = async ({
	packetSink,
	timeResolution,
	targetTimestamp,
	signal,
	bufferedUntil,
}: {
	packetSink: Pick<EncodedPacketSink, 'getKeyPacket'>;
	timeResolution: number;
	targetTimestamp: number;
	signal: AbortSignal | null;
	bufferedUntil: number;
}) => {
	const timestamp = snapToTrackTimeResolution(targetTimestamp, timeResolution);
	// Older Mediabunny versions ignore the signal. In that case, still skip
	// verification if the iterator was destroyed during the index lookup.
	const lookupOptions = signal ? {signal} : {};
	const indexedKey = await packetSink.getKeyPacket(timestamp, {
		...lookupOptions,
		metadataOnly: true,
	});
	if (signal?.aborted) {
		return false;
	}

	if (!indexedKey || hasFrameStarted(indexedKey.timestamp, bufferedUntil)) {
		return true;
	}

	// Open GOPs can be marked as keyframes even though samples() must decode
	// from an earlier keyframe. Verify only when restarting could skip work.
	const verifiedKey = await packetSink.getKeyPacket(timestamp, {
		...lookupOptions,
		verifyKeyPackets: true,
	});
	return !verifiedKey || hasFrameStarted(verifiedKey.timestamp, bufferedUntil);
};
