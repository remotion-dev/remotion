import {createContext, useContext} from 'react';
import {Loop, LoopTimelineContext} from '../loop/index.js';
import {SequenceContext} from '../SequenceContext.js';
import {useCurrentFrame} from '../use-current-frame.js';

// A media trim is a source-frame offset, unlike elapsed time inherited from a Sequence.
export const Html5MediaTrimContext = createContext(0);

export const useMediaStartsAt = () => {
	const parentSequence = useContext(SequenceContext);
	return parentSequence?.cumulatedNegativeFrom ?? 0;
};

export type LoopVolumeCurveBehavior = 'repeat' | 'extend';

export const getExtendedVolumeFrameOffset = (
	durationInFrames: number,
	iteration: number,
	mediaClockRate: number,
	loopClockRate: number,
) => (durationInFrames * iteration * mediaClockRate) / loopClockRate;

// A clipped first cycle starts at zero. Later cycles reset at source boundaries.
export const getRepeatedVolumeFrame = (
	frame: number,
	startsAt: number,
	frameInLoop: number,
) => Math.max(0, Math.min(frame + startsAt, frameInLoop));

/**
 * When passing a function as the prop for `volume`,
 * we calculate the way more intuitive value for currentFrame
 */
export const useFrameForVolumeProp = (behavior: LoopVolumeCurveBehavior) => {
	const loop = Loop.useLoop();
	const loopTimeline = useContext(LoopTimelineContext);
	const sequenceContext = useContext(SequenceContext);
	const frame = useCurrentFrame();
	const startsAt = useMediaStartsAt();
	if (behavior === 'repeat' || loop === null) {
		return frame + startsAt;
	}

	// Loop durations use the parent's clock, while volume callbacks use the
	// media's clock, including rates applied inside the loop.
	return (
		frame +
		startsAt +
		getExtendedVolumeFrameOffset(
			loop.durationInFrames,
			loop.iteration,
			sequenceContext?.playbackRate ?? 1,
			loopTimeline?.playbackRate ?? 1,
		)
	);
};
