import React, {
	createContext,
	useCallback,
	useContext,
	useMemo,
	useState,
} from 'react';
import {
	getTimelineSelectionKey,
	type TimelineEasingSelection,
	type TimelineKeyframeSelection,
} from './TimelineSelection';

type TimelineDraggedKeyframe = Omit<TimelineKeyframeSelection, 'type'>;
type TimelineDraggedEasing = Omit<TimelineEasingSelection, 'type'>;

const getDraggedKeyframeKey = (keyframe: TimelineDraggedKeyframe) =>
	getTimelineSelectionKey({type: 'keyframe', ...keyframe});

const getDraggedEasingKey = (easing: TimelineDraggedEasing) =>
	getTimelineSelectionKey({type: 'easing', ...easing});

const emptyDraggedKeys = new Set<string>();

type TimelineKeyframeDragStateContextValue = {
	readonly clearDraggedKeyframes: () => void;
	readonly isEasingDragging: (easing: TimelineDraggedEasing) => boolean;
	readonly isKeyframeDragging: (keyframe: TimelineDraggedKeyframe) => boolean;
	readonly setDraggedEasings: (
		easings: readonly TimelineDraggedEasing[],
	) => void;
	readonly setDraggedKeyframes: (
		keyframes: readonly TimelineDraggedKeyframe[],
	) => void;
};

const TimelineKeyframeDragStateContext =
	createContext<TimelineKeyframeDragStateContextValue>({
		clearDraggedKeyframes: () => undefined,
		isEasingDragging: () => false,
		isKeyframeDragging: () => false,
		setDraggedEasings: () => undefined,
		setDraggedKeyframes: () => undefined,
	});

export const TimelineKeyframeDragStateProvider: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const [draggedKeys, setDraggedKeys] =
		useState<ReadonlySet<string>>(emptyDraggedKeys);
	const [draggedEasingKeys, setDraggedEasingKeys] =
		useState<ReadonlySet<string>>(emptyDraggedKeys);

	const setDraggedKeyframes = useCallback(
		(keyframes: readonly TimelineDraggedKeyframe[]) => {
			setDraggedKeys(new Set(keyframes.map(getDraggedKeyframeKey)));
		},
		[],
	);

	const setDraggedEasings = useCallback(
		(easings: readonly TimelineDraggedEasing[]) => {
			setDraggedEasingKeys(new Set(easings.map(getDraggedEasingKey)));
		},
		[],
	);

	const clearDraggedKeyframes = useCallback(() => {
		setDraggedKeys(emptyDraggedKeys);
		setDraggedEasingKeys(emptyDraggedKeys);
	}, []);

	const isKeyframeDragging = useCallback(
		(keyframe: TimelineDraggedKeyframe) => {
			return draggedKeys.has(getDraggedKeyframeKey(keyframe));
		},
		[draggedKeys],
	);

	const isEasingDragging = useCallback(
		(easing: TimelineDraggedEasing) => {
			return draggedEasingKeys.has(getDraggedEasingKey(easing));
		},
		[draggedEasingKeys],
	);

	const value = useMemo(
		(): TimelineKeyframeDragStateContextValue => ({
			clearDraggedKeyframes,
			isEasingDragging,
			isKeyframeDragging,
			setDraggedEasings,
			setDraggedKeyframes,
		}),
		[
			clearDraggedKeyframes,
			isEasingDragging,
			isKeyframeDragging,
			setDraggedEasings,
			setDraggedKeyframes,
		],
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
