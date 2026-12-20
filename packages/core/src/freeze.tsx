import React, {createContext, useContext, useMemo} from 'react';
import {
	SequenceActivityDormantContext,
	SequenceActivityTimelineContext,
} from './sequence-activity-context.js';
import type {SequenceContextType} from './SequenceContext.js';
import {SequenceContext} from './SequenceContext.js';
import {useTimelineContext} from './timeline-position-state.js';
import type {TimelineContextValue} from './TimelineContext.js';
import {TimelineContext} from './TimelineContext.js';
import {useCurrentFrame} from './use-current-frame.js';
import {useVideoConfig} from './use-video-config.js';

type FreezeProps = {
	readonly frame: number;
	readonly children: React.ReactNode;
	readonly active?: boolean | ((f: number) => boolean);
	readonly _remotionInternalIsPremounting?: boolean;
};

const NonPremountFreezeContext = createContext(false);

export const useIsInsideNonPremountFreeze = () =>
	useContext(NonPremountFreezeContext);

/*
 * @description Freezes its children at the specified frame when rendering videos.
 * @see [Documentation](https://remotion.dev/docs/freeze)
 */
export const Freeze: React.FC<FreezeProps> = ({
	frame: frameToFreeze,
	children,
	active = true,
	_remotionInternalIsPremounting = false,
}) => {
	const frame = useCurrentFrame();
	const videoConfig = useVideoConfig();

	if (typeof frameToFreeze === 'undefined') {
		throw new Error(
			`The <Freeze /> component requires a 'frame' prop, but none was passed.`,
		);
	}

	if (typeof frameToFreeze !== 'number') {
		throw new Error(
			`The 'frame' prop of <Freeze /> must be a number, but is of type ${typeof frameToFreeze}`,
		);
	}

	if (Number.isNaN(frameToFreeze)) {
		throw new Error(
			`The 'frame' prop of <Freeze /> must be a real number, but it is NaN.`,
		);
	}

	if (!Number.isFinite(frameToFreeze)) {
		throw new Error(
			`The 'frame' prop of <Freeze /> must be a finite number, but it is ${frameToFreeze}.`,
		);
	}

	const isActive = useMemo(() => {
		if (typeof active === 'boolean') {
			return active;
		}

		if (typeof active === 'function') {
			return active(frame);
		}
	}, [active, frame]);

	const timelineContext = useTimelineContext();
	const activityDormant = useContext(SequenceActivityDormantContext);
	const sequenceContext = useContext(SequenceContext);
	const isInsideNonPremountFreeze = useIsInsideNonPremountFreeze();

	const relativeFrom = sequenceContext?.relativeFrom ?? 0;
	const playbackRate = sequenceContext?.playbackRate ?? 1;
	const {audioAndVideoTags} = timelineContext;

	// Advancing the outer timeline must not invalidate the frozen clock.
	const frozenTimelineValue: TimelineContextValue = useMemo(() => {
		return {
			audioAndVideoTags,
			isPlaying: () => false,
			isInsideFreeze: true,
			frame: {
				[videoConfig.id]: frameToFreeze / playbackRate + relativeFrom,
			},
		};
	}, [
		audioAndVideoTags,
		videoConfig.id,
		frameToFreeze,
		relativeFrom,
		playbackRate,
	]);

	const newSequenceContext: SequenceContextType | null = useMemo(() => {
		if (!sequenceContext) {
			return null;
		}

		if (!isActive) {
			return sequenceContext;
		}

		return {
			...sequenceContext,
			cumulatedFrom: 0,
			frameMapping: null,
			getLoopWindow: null,
			// A freeze can seek media past the surrounding sequence's playback window.
			getLocalFrameEnd: (throughFrame) =>
				Math.max(
					sequenceContext.getLocalFrameEnd(throughFrame),
					frameToFreeze + 1,
				),
		};
	}, [sequenceContext, isActive, frameToFreeze]);
	const providedTimeline = isActive ? frozenTimelineValue : timelineContext;

	return (
		<NonPremountFreezeContext.Provider
			value={
				isInsideNonPremountFreeze ||
				(Boolean(isActive) && !_remotionInternalIsPremounting)
			}
		>
			<TimelineContext.Provider value={providedTimeline}>
				<SequenceActivityTimelineContext.Provider
					value={activityDormant ? providedTimeline : null}
				>
					<SequenceContext.Provider value={newSequenceContext}>
						{children}
					</SequenceContext.Provider>
				</SequenceActivityTimelineContext.Provider>
			</TimelineContext.Provider>
		</NonPremountFreezeContext.Provider>
	);
};
