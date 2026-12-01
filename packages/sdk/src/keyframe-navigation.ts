const isKeyframeInTimelineRange = (
	frame: number,
	durationInFrames: number,
): boolean => {
	return frame >= 0 && frame < durationInFrames;
};

const snapToTimelineFrame = (frame: number, durationInFrames: number) =>
	Math.min(Math.round(frame), durationInFrames - 1);

export const getPreviousKeyframeDisplayFrame = (
	keyframes: readonly {frame: number}[],
	currentDisplayFrame: number,
	durationInFrames: number,
): number | null => {
	let previous: number | null = null;
	for (const keyframe of keyframes) {
		if (!isKeyframeInTimelineRange(keyframe.frame, durationInFrames)) {
			continue;
		}

		const frame = snapToTimelineFrame(keyframe.frame, durationInFrames);
		if (
			frame < currentDisplayFrame &&
			(previous === null || frame > previous)
		) {
			previous = frame;
		}
	}

	return previous;
};

export const getNextKeyframeDisplayFrame = (
	keyframes: readonly {frame: number}[],
	currentDisplayFrame: number,
	durationInFrames: number,
): number | null => {
	let next: number | null = null;
	for (const keyframe of keyframes) {
		if (!isKeyframeInTimelineRange(keyframe.frame, durationInFrames)) {
			continue;
		}

		const frame = snapToTimelineFrame(keyframe.frame, durationInFrames);
		if (frame > currentDisplayFrame && (next === null || frame < next)) {
			next = frame;
		}
	}

	return next;
};

export const hasKeyframeAtSourceFrame = (
	keyframes: readonly {frame: number}[],
	sourceFrame: number,
): boolean => {
	return keyframes.some((keyframe) => keyframe.frame === sourceFrame);
};
