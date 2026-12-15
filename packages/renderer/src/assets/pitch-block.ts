// Align overlap-add windows with the composition clock, independently of
// how it was divided between renderers. Keep enough lookahead after the
// crossfade for the WSOLA search and its analysis window.
export const PITCH_CROSSFADE_SECONDS = 0.01;

export const getPitchBlock = (frame: number, fps: number) => {
	const size = Math.ceil(fps / 2);
	const start = Math.floor(frame / size) * size;
	const end = start + size;
	return {start, end, through: end + Math.ceil(fps * 0.05)};
};

export const getPitchedAudioRange = ({
	frames,
	fps,
	durationInFrames,
}: {
	frames: number[];
	fps: number;
	durationInFrames: number;
}): Window['remotion_pitchedAudioRange'] => {
	const first = frames[0];
	const last = frames[frames.length - 1];
	// Disjoint ranges concatenate on a different output clock.
	if (
		last - first + 1 !== frames.length ||
		(first === 0 && last >= durationInFrames - 1)
	) {
		return null;
	}

	const block = getPitchBlock(first, fps);
	const from =
		first - block.start < Math.ceil(fps * PITCH_CROSSFADE_SECONDS)
			? getPitchBlock(Math.max(0, block.start - 1), fps).start
			: block.start;
	const to = Math.max(
		last + 1,
		Math.min(durationInFrames, getPitchBlock(last, fps).through),
	);
	return {first, last, from, to};
};
