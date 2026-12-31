import {getMp4BrandForExtension} from './get-mp4-brand';
import type {AudioCodec} from './options/audio-codec';

export const AAC_PACKET_SAMPLES = 1024;

// FFmpeg's native AAC-LC encoder adds one packet of delay. ADTS cannot
// signal it, so shift the input when muxing into a container with edit lists.
export const AAC_ENCODER_DELAY_IN_PACKETS = 1;

// Warm up rate control before the cut. Two packets were insufficient for
// the nested-clip regression in render-media-sample-rate.test.ts.
export const AAC_PREROLL_PACKETS = 32;
// Allow lookahead and cover a partial final packet.
export const AAC_POSTROLL_PACKETS = 2;

const roundWithFix = (targetTime: number) => {
	// Round values where the fractional part is > 0.4999999 up to the next integer,
	// otherwise round down. This addresses floating-point precision issues that can
	// lead to audio imperfections, such as demonstrated in https://github.com/remotion-dev/remotion/issues/6010
	if (targetTime % 1 > 0.4999999) {
		return Math.ceil(targetTime);
	}

	return Math.floor(targetTime);
};

export const getClosestAacPacket = (time: number, sampleRate: number) =>
	roundWithFix((time * sampleRate) / AAC_PACKET_SAMPLES);

export const getAacPrimingInputArgs = ({
	audioCodec,
	sampleRate,
	outputExtension,
}: {
	audioCodec: AudioCodec | null;
	sampleRate: number;
	outputExtension: string | null;
}): string[] => {
	if (audioCodec !== 'aac') {
		return [];
	}

	// Only containers with edit lists can carry the shift
	const extension = outputExtension?.toLowerCase() ?? null;
	if (
		extension !== 'mp4' &&
		extension !== 'mov' &&
		getMp4BrandForExtension(extension) === null
	) {
		return [];
	}

	const delayInMicroseconds = Math.round(
		((AAC_ENCODER_DELAY_IN_PACKETS * AAC_PACKET_SAMPLES) / sampleRate) *
			1_000_000,
	);

	return ['-itsoffset', `-${delayInMicroseconds}us`];
};
