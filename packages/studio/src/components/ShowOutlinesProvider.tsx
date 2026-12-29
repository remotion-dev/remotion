import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
	EditorShowOutlinesContext,
	loadEditorShowOutlinesOption,
	persistEditorShowOutlinesOption,
} from '../state/editor-outlines';
import {
	createTimelineSequenceHoverStore,
	TimelineSequenceHoverContext,
} from '../state/timeline-sequence-hover';

const browserStudioPointerLeaveEvent = 'remotion-browser-studio-pointerleave';

export const ShowOutlinesProvider: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const [editorShowOutlines, setEditorShowOutlinesState] = useState(() =>
		loadEditorShowOutlinesOption(),
	);
	const setEditorShowOutlines = useCallback(
		(newValue: (prevState: boolean) => boolean) => {
			setEditorShowOutlinesState((prevState) => {
				const newVal = newValue(prevState);
				persistEditorShowOutlinesOption(newVal);
				return newVal;
			});
		},
		[],
	);

	const editorShowOutlinesCtx = useMemo(() => {
		return {
			editorShowOutlines,
			setEditorShowOutlines,
		};
	}, [editorShowOutlines, setEditorShowOutlines]);
	return (
		<EditorShowOutlinesContext.Provider value={editorShowOutlinesCtx}>
			{children}
		</EditorShowOutlinesContext.Provider>
	);
};

export const TimelineSequenceHoverProvider: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const timelineSequenceHoverStore = useMemo(
		() => createTimelineSequenceHoverStore(),
		[],
	);
	useEffect(() => {
		const onPointerLeave = () => {
			timelineSequenceHoverStore.clear('timeline');
		};

		window.addEventListener('pointerleave', onPointerLeave);
		window.addEventListener(browserStudioPointerLeaveEvent, onPointerLeave);
		return () => {
			window.removeEventListener('pointerleave', onPointerLeave);
			window.removeEventListener(
				browserStudioPointerLeaveEvent,
				onPointerLeave,
			);
		};
	}, [timelineSequenceHoverStore]);

	return (
		<TimelineSequenceHoverContext.Provider value={timelineSequenceHoverStore}>
			{children}
		</TimelineSequenceHoverContext.Provider>
	);
};
