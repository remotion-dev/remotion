export const calculateNextFrame = ({
	elapsedFrames,
	currentFrame: startFrame,
	playbackSpeed,
	actualLastFrame,
	actualFirstFrame,
	previousElapsedFrames,
	shouldLoop,
}: {
	elapsedFrames: number;
	currentFrame: number;
	playbackSpeed: number;
	actualFirstFrame: number;
	actualLastFrame: number;
	previousElapsedFrames: number;
	shouldLoop: boolean;
}): {nextFrame: number; framesToAdvance: number; hasEnded: boolean} => {
	const framesToAdvance =
		(Math.floor(elapsedFrames) - Math.floor(previousElapsedFrames)) *
		Math.sign(playbackSpeed);

	const nextFrame = framesToAdvance + startFrame;
	const isCurrentFrameOutside =
		startFrame > actualLastFrame || startFrame < actualFirstFrame;
	const isNextFrameOutside =
		nextFrame > actualLastFrame || nextFrame < actualFirstFrame;

	const hasEnded = !shouldLoop && isNextFrameOutside && !isCurrentFrameOutside;
	if (shouldLoop && isNextFrameOutside && !isCurrentFrameOutside) {
		const playbackRange = actualLastFrame - actualFirstFrame + 1;
		const frameWithinRange = (nextFrame - actualFirstFrame) % playbackRange;
		return {
			nextFrame:
				actualFirstFrame + ((frameWithinRange + playbackRange) % playbackRange),
			framesToAdvance,
			hasEnded,
		};
	}

	if (playbackSpeed > 0) {
		// Play forwards
		if (isNextFrameOutside) {
			return {
				nextFrame: actualFirstFrame,
				framesToAdvance,
				hasEnded,
			};
		}

		return {nextFrame, framesToAdvance, hasEnded};
	}

	// Reverse playback
	if (isNextFrameOutside) {
		return {nextFrame: actualLastFrame, framesToAdvance, hasEnded};
	}

	return {nextFrame, framesToAdvance, hasEnded};
};
