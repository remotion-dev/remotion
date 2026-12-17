import React, {
	createContext,
	useCallback,
	useContext,
	useMemo,
	useState,
} from 'react';
import {
	getTimelineSelectionKey,
	type TimelineKeyframeSelection,
} from './TimelineSelection';

type TimelineDraggedKeyframe = Omit<TimelineKeyframeSelection, 'type'>;

const getDraggedKeyframeKey = (keyframe: TimelineDraggedKeyframe) =>
	getTimelineSelectionKey({type: 'keyframe', ...keyframe});

const emptyDraggedKeyframes = new Set<string>();

type TimelineKeyframeDragStateContextValue = {
	readonly clearDraggedKeyframes: () => void;
	readonly isKeyframeDragging: (keyframe: TimelineDraggedKeyframe) => boolean;
	readonly setDraggedKeyframes: (
		keyframes: readonly TimelineDraggedKeyframe[],
	) => void;
};

const TimelineKeyframeDragStateContext =
	createContext<TimelineKeyframeDragStateContextValue>({
		clearDraggedKeyframes: () => undefined,
		isKeyframeDragging: () => false,
		setDraggedKeyframes: () => undefined,
	});

export const TimelineKeyframeDragStateProvider: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const [draggedKeys, setDraggedKeys] = useState<ReadonlySet<string>>(
		emptyDraggedKeyframes,
	);

	const setDraggedKeyframes = useCallback(
		(keyframes: readonly TimelineDraggedKeyframe[]) => {
			setDraggedKeys(new Set(keyframes.map(getDraggedKeyframeKey)));
		},
		[],
	);

	const clearDraggedKeyframes = useCallback(() => {
		setDraggedKeys(emptyDraggedKeyframes);
	}, []);

	const isKeyframeDragging = useCallback(
		(keyframe: TimelineDraggedKeyframe) => {
			return draggedKeys.has(getDraggedKeyframeKey(keyframe));
		},
		[draggedKeys],
	);

	const value = useMemo(
		(): TimelineKeyframeDragStateContextValue => ({
			clearDraggedKeyframes,
			isKeyframeDragging,
			setDraggedKeyframes,
		}),
		[clearDraggedKeyframes, isKeyframeDragging, setDraggedKeyframes],
	);

	return (
		<TimelineKeyframeDragStateContext.Provider value={value}>
			{children}
		</TimelineKeyframeDragStateContext.Provider>
	);
};

export const useTimelineKeyframeDragState = () => {
	return useContext(TimelineKeyframeDragStateContext);
};
