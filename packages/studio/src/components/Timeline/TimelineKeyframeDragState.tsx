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

type TimelineDraggedEasing = Omit<
	TimelineEasingSelection,
	'type' | 'segmentIndex'
>;

const getDraggedKeyframeKey = (keyframe: TimelineDraggedKeyframe) =>
	getTimelineSelectionKey({type: 'keyframe', ...keyframe});

const getDraggedEasingKey = ({
	nodePathInfo,
	fromFrame,
	toFrame,
}: TimelineDraggedEasing) =>
	JSON.stringify([
		getDraggedKeyframeKey({nodePathInfo, frame: fromFrame}),
		toFrame,
	]);

const emptyDraggedKeyframes = new Set<string>();

type TimelineKeyframeDragStateContextValue = {
	readonly clearDraggedKeyframes: () => void;
	readonly isKeyframeDragging: (keyframe: TimelineDraggedKeyframe) => boolean;
	readonly isEasingDragging: (easing: TimelineDraggedEasing) => boolean | null;
	readonly setDraggedKeyframes: (
		keyframes: readonly TimelineDraggedKeyframe[],
	) => void;
	readonly setDraggedEasings: (
		easings: readonly TimelineDraggedEasing[],
	) => void;
};

const TimelineKeyframeDragStateContext =
	createContext<TimelineKeyframeDragStateContextValue>({
		clearDraggedKeyframes: () => undefined,
		isKeyframeDragging: () => false,
		isEasingDragging: () => null,
		setDraggedKeyframes: () => undefined,
		setDraggedEasings: () => undefined,
	});

export const TimelineKeyframeDragStateProvider: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const [draggedKeys, setDraggedKeys] = useState<ReadonlySet<string>>(
		emptyDraggedKeyframes,
	);
	const [draggedEasingKeys, setDraggedEasingKeys] =
		useState<ReadonlySet<string> | null>(null);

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
		setDraggedKeys(emptyDraggedKeyframes);
		setDraggedEasingKeys(null);
	}, []);

	const isKeyframeDragging = useCallback(
		(keyframe: TimelineDraggedKeyframe) => {
			return draggedKeys.has(getDraggedKeyframeKey(keyframe));
		},
		[draggedKeys],
	);

	const isEasingDragging = useCallback(
		(easing: TimelineDraggedEasing) => {
			return draggedEasingKeys === null
				? null
				: draggedEasingKeys.has(getDraggedEasingKey(easing));
		},
		[draggedEasingKeys],
	);

	const value = useMemo(
		(): TimelineKeyframeDragStateContextValue => ({
			clearDraggedKeyframes,
			isKeyframeDragging,
			isEasingDragging,
			setDraggedKeyframes,
			setDraggedEasings,
		}),
		[
			clearDraggedKeyframes,
			isKeyframeDragging,
			isEasingDragging,
			setDraggedKeyframes,
			setDraggedEasings,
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
