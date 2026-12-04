import {spring} from 'remotion';

export const getSlideOffset = (framesFromCut: number, fps: number) => {
	const distance = 116;
	const offset = spring({
		frame: framesFromCut + 6,
		fps,
		from: 0,
		to: -distance,
		config: {mass: 1, stiffness: 400, damping: 40, overshootClamping: true},
		durationInFrames: 36,
		durationRestThreshold: 0.001,
	});

	// The next scene starts below center and finishes the same upward motion.
	return framesFromCut < 0 ? offset : distance + offset;
};
