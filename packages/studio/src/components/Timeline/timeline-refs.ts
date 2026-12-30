import React, {useContext} from 'react';
import {createTimelineState} from './imperative-state';
import {createTimelineScrollLogic} from './timeline-scroll-logic';

const createTimelineElements = () => {
	const loopRef = React.createRef<{
		loop: boolean;
		setLoop: (value: boolean) => void;
	}>();
	const sliderAreaRef = React.createRef<HTMLDivElement>();
	const scrollableRef = React.createRef<HTMLDivElement>();
	const timelineVerticalScroll = React.createRef<HTMLDivElement>();
	const timelineRulerRef = React.createRef<HTMLDivElement>();
	const timelineViewportRef = React.createRef<HTMLDivElement>();

	const timelineDurationRef = React.createRef<{
		getDuration: (durationInFrames: number) => number | null;
	}>();

	// Geometry of mounted timeline bars. Reading this ref never subscribes the
	// inspector to timeline updates or walks the underlying sequence tree.
	const timelineLayerLayoutsRef = {
		current: new Map<
			string,
			{
				readonly marginLeft: number;
				readonly media: {readonly left: number; readonly width: number} | null;
			}
		>(),
	};

	const updateViewport = React.createRef<() => void>();
	return {
		loopRef,
		sliderAreaRef,
		scrollableRef,
		timelineVerticalScroll,
		timelineRulerRef,
		timelineViewportRef,
		timelineDurationRef,
		timelineLayerLayoutsRef,
		updateAssetDropFrame: React.createRef<(frame: number | null) => void>(),
		inMarkerAreaRef: React.createRef<HTMLDivElement>(),
		outMarkerAreaRef: React.createRef<HTMLDivElement>(),
		inPointerHandle: React.createRef<HTMLDivElement>(),
		outPointerHandle: React.createRef<HTMLDivElement>(),
		redrawTimelineSliderFast: React.createRef<{
			draw: (frame: number, width?: number) => void;
		}>(),
		updateViewport,
		syncTimelineViewport: () => updateViewport.current?.(),
		...createTimelineState(),
	};
};

export type TimelineElements = ReturnType<typeof createTimelineElements>;

export const createTimelineRefs = () => {
	const elements = createTimelineElements();
	return {...elements, ...createTimelineScrollLogic(elements)};
};

export type TimelineRefs = ReturnType<typeof createTimelineRefs>;
export const TimelineRefsContext = React.createContext(createTimelineRefs());
export const useTimelineRefs = () => useContext(TimelineRefsContext);
