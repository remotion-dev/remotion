import type {EncodedPacketSink} from 'mediabunny';
import {
	hasFrameStarted,
	snapToTrackTimeResolution,
} from './helpers/has-frame-started';

export const shouldAdvanceVideoIterator = async ({
	packetSink,
	timeResolution,
	targetTimestamp,
	bufferedUntil,
}: {
	packetSink: Pick<EncodedPacketSink, 'getKeyPacket'>;
	timeResolution: number;
	targetTimestamp: number;
	bufferedUntil: number;
}) => {
	const timestamp = snapToTrackTimeResolution(targetTimestamp, timeResolution);
	const indexedKey = await packetSink.getKeyPacket(timestamp, {
		metadataOnly: true,
	});
	if (!indexedKey || hasFrameStarted(indexedKey.timestamp, bufferedUntil)) {
		return true;
	}

	// Open GOPs can be marked as keyframes even though samples() must decode
	// from an earlier keyframe. Verify only when restarting could skip work.
	const verifiedKey = await packetSink.getKeyPacket(timestamp, {
		verifyKeyPackets: true,
	});
	return !verifiedKey || hasFrameStarted(verifiedKey.timestamp, bufferedUntil);
};
