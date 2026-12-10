import {Internals, type LoopVolumeCurveBehavior} from 'remotion';
import {getTimeInSeconds} from './get-time-in-seconds';

export const frameForVolumeProp = ({
	behavior,
	loop,
	assetDurationInSeconds,
	fps,
	frame,
	startsAt,
	playbackRate,
	trimBefore,
	trimAfter,
}: {
	behavior: LoopVolumeCurveBehavior;
	loop: boolean;
	assetDurationInSeconds: number | null;
	fps: number;
	frame: number;
	startsAt: number;
	playbackRate: number;
	trimBefore: number | undefined;
	trimAfter: number | undefined;
}) => {
	if (!loop) {
		return frame + startsAt;
	}

	if (behavior === 'extend') {
		return frame + startsAt;
	}

	const sourceTime = getTimeInSeconds({
		loop: true,
		mediaDurationInSeconds: assetDurationInSeconds,
		unloopedTimeInSeconds: frame / fps,
		src: '',
		trimBefore,
		trimAfter,
		playbackRate,
		fps,
		ifNoMediaDuration: 'infinity',
	})!;
	const frameInLoop = (sourceTime * fps - (trimBefore ?? 0)) / playbackRate;
	return Internals.getRepeatedVolumeFrame(frame, startsAt, frameInLoop);
};
