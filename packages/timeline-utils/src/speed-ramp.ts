// A speed ramp is a playback rate that changes over time. It is described by
// the distance traveled through the source at the start of each output frame:
// `positions[0]` is 0 and `positions[f + 1]` is `positions[f] + rateAt(f)`.
// The positions have the unit of the rates, for example peaks per frame.
export const accumulatePlaybackRates = (
	playbackRates: ArrayLike<number>,
): Float64Array => {
	const positions = new Float64Array(playbackRates.length + 1);
	for (let frame = 0; frame < playbackRates.length; frame++) {
		positions[frame + 1] = positions[frame] + playbackRates[frame];
	}

	return positions;
};

// A frame keeps its rate until the next frame starts. Outside of the known
// frames, the nearest rate continues.
export const getSpeedRampPosition = ({
	positions,
	frame,
}: {
	readonly positions: ArrayLike<number>;
	readonly frame: number;
}) => {
	if (positions.length < 2) {
		return (positions[0] ?? 0) + frame;
	}

	const index = Math.max(0, Math.min(positions.length - 2, Math.floor(frame)));
	return (
		positions[index] +
		(frame - index) * (positions[index + 1] - positions[index])
	);
};
