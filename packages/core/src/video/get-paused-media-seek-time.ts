// Aim a paused media seek at the middle of the composition frame that contains
// `desiredTime`. Chrome truncates HTMLMediaElement.currentTime to whole
// microseconds, so seeking to the exact frame start can land just before the
// frame PTS and decode the previous picture. Rendering already applies the
// same half-frame offset in seek-until-right.ts.

const FRAME_INDEX_EPSILON = 1e-6;

export const getPausedMediaSeekTime = ({
	desiredTime,
	fps,
}: {
	desiredTime: number;
	fps: number;
}) => {
	if (!Number.isFinite(desiredTime) || !Number.isFinite(fps) || fps <= 0) {
		return desiredTime;
	}

	const frameIndex = Math.floor(desiredTime * fps + FRAME_INDEX_EPSILON);
	return (frameIndex + 0.5) / fps;
};
