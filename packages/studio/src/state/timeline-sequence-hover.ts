import {
	createEditorHoverController,
	useEditorHover,
	useEditorSequenceHover,
} from '@remotion/sdk';
import type {EditorHover, EditorHoverController} from '@remotion/sdk';
import {createContext, useContext} from 'react';
import type {SequenceNodePathInfo} from '../helpers/get-timeline-sequence-sort-key';

export type TimelineSequenceHover = EditorHover;

export const createTimelineSequenceHoverStore = createEditorHoverController;

export const TimelineSequenceHoverContext =
	createContext<EditorHoverController>(createTimelineSequenceHoverStore());

export const useTimelineSequenceHoverState = () => {
	return useEditorHover(useContext(TimelineSequenceHoverContext));
};

export const useSetTimelineSequenceHover = () => {
	return useContext(TimelineSequenceHoverContext).setHoveredSequence;
};

export const useTimelineSequenceHover = (
	nodePathInfo: SequenceNodePathInfo | null,
) => {
	return useEditorSequenceHover({
		controller: useContext(TimelineSequenceHoverContext),
		nodePathInfo,
		source: 'timeline',
	});
};
