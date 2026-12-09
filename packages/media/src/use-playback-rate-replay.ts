import {useContext, useLayoutEffect, useRef} from 'react';
import {Internals} from 'remotion';

type Clock = {
	absoluteFrame: number;
	localFrame: number;
	sequenceRate: number;
	rate: number;
	sourceFrame: number;
	src: string;
	trimBefore: number | undefined;
};

export const usePlaybackRateReplay = ({
	absoluteFrame,
	localFrame,
	sequenceRate,
	rate,
	src,
	trimBefore,
}: Omit<Clock, 'sourceFrame'>) => {
	const replaying = useContext(Internals.PlaybackRateReplayContext);
	const enabled = replaying !== null;
	const clock = useRef<Clock | null>(null);

	useLayoutEffect(() => {
		if (!enabled) {
			return;
		}

		const previous = clock.current;
		let sourceFrame = localFrame * rate;
		if (
			previous &&
			previous.src === src &&
			previous.trimBefore === trimBefore
		) {
			const framesElapsed = absoluteFrame - previous.absoluteFrame;
			const localElapsed = localFrame - previous.localFrame;
			const expectedElapsed = framesElapsed * previous.sequenceRate;
			// A loop wrap or a change to the sequence's authored source position
			// invalidates the previous clock.
			if (
				framesElapsed >= 0 &&
				framesElapsed <= 1 &&
				Math.abs(localElapsed - expectedElapsed) < 0.000001
			) {
				// The rate committed on the previous frame applies to the interval
				// elapsed since that frame.
				sourceFrame = previous.sourceFrame + localElapsed * previous.rate;
			}
		}

		clock.current = {
			absoluteFrame,
			localFrame,
			sequenceRate,
			rate,
			sourceFrame,
			src,
			trimBefore,
		};
	}, [absoluteFrame, enabled, localFrame, rate, sequenceRate, src, trimBefore]);

	return {
		clock,
		replaying: replaying === true,
	};
};
