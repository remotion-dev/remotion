// Timestamps in seconds can land a fraction of a sample either side of an
// integer. Preserve fractional seeks but never interpolate past a trim point.
export const getAudioSampleRange = (
	buffer: AudioBuffer,
	slice: {sourceOffsetInSeconds: number; sourceDurationInSeconds: number},
) => {
	const start = slice.sourceOffsetInSeconds * buffer.sampleRate;
	const first = Math.floor(start + 1e-6);
	const end = Math.min(
		buffer.length,
		Math.ceil(start + slice.sourceDurationInSeconds * buffer.sampleRate - 1e-6),
	);
	return {first, end, offset: Math.max(0, start - first)};
};
