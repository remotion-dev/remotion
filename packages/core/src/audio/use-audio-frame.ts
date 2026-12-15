import {createContext, useContext} from 'react';
import {Loop} from '../loop/index.js';
import {SequenceContext} from '../SequenceContext.js';
import {useCurrentFrame} from '../use-current-frame.js';

// A media trim is a source-frame offset, unlike elapsed time inherited from a Sequence.
export const Html5MediaTrimContext = createContext(0);

export const useMediaStartsAt = () => {
	const parentSequence = useContext(SequenceContext);
	return parentSequence?.cumulatedNegativeFrom ?? 0;
};

export type LoopVolumeCurveBehavior = 'repeat' | 'extend';

// How far callback time has advanced in an enclosing loop. The source clock
// of the child still starts at the trim point on every pass.
export const useLoopCallbackOffset = (behavior: LoopVolumeCurveBehavior) => {
	const loop = Loop.useLoop();
	const sequence = useContext(SequenceContext);
	if (behavior === 'repeat' || loop === null) return 0;

	return loop.iteration === 0
		? 0
		: loop.iteration * (sequence?.loopDuration ?? loop.durationInFrames);
};

export const useFrameForVolumeProp = (behavior: LoopVolumeCurveBehavior) => {
	const frame = useCurrentFrame();
	const startsAt = useMediaStartsAt();
	const extension = useLoopCallbackOffset(behavior);
	return frame + startsAt + extension;
};
