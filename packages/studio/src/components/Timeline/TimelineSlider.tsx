import React, {
	useCallback,
	useContext,
	useImperativeHandle,
	useLayoutEffect,
	useRef,
} from 'react';
import {Internals, useVideoConfig} from 'remotion';
import {TIMELINE_PLAYHEAD_COLOR} from '../../helpers/colors';
import {getXPositionOfItemInTimelineImperatively} from '../../helpers/get-left-of-timeline-slider';
import {useTimelineRefs} from './timeline-refs';
import {TimelineSliderHandle} from './TimelineSliderHandle';
import {TimelineWidthContext} from './TimelineWidthProvider';

const clippingContainer: React.CSSProperties = {
	position: 'absolute',
	top: 0,
	left: 0,
	width: '100%',
	height: '100vh',
	overflow: 'hidden',
	pointerEvents: 'none',
};

const slider: React.CSSProperties = {
	position: 'absolute',
	top: 0,
	left: 0,
	height: '100%',
};

const PLAYHEAD_LINE_WIDTH = 1;

const line: React.CSSProperties = {
	height: '100vh',
	width: PLAYHEAD_LINE_WIDTH,
	position: 'fixed',
	backgroundColor: TIMELINE_PLAYHEAD_COLOR,
};

const PLAYHEAD_CENTER_OFFSET = PLAYHEAD_LINE_WIDTH / 2;

const getTimelineSliderTransform = ({
	durationInFrames,
	frame,
	scrollLeft,
	width,
}: {
	durationInFrames: number;
	frame: number;
	scrollLeft: number;
	width: number;
}) => {
	const left = getXPositionOfItemInTimelineImperatively(
		frame,
		durationInFrames,
		width,
	);

	return `translateX(${left - scrollLeft - PLAYHEAD_CENTER_OFFSET}px)`;
};

export const TimelineSlider: React.FC = () => {
	const videoConfig = Internals.useUnsafeVideoConfig();
	const timelineWidth = useContext(TimelineWidthContext);
	if (videoConfig === null || timelineWidth === null) {
		return null;
	}

	return <TimelineSliderInner timelineWidth={timelineWidth} />;
};

const TimelineSliderInner: React.FC<{
	readonly timelineWidth: number;
}> = ({timelineWidth}) => {
	const {
		scrollableRef,
		getCurrentFrame,
		redrawTimelineSliderFast,
		getCurrentDuration,
	} = useTimelineRefs();

	const videoConfig = useVideoConfig();
	const timelinePosition = Internals.Timeline.useTimelinePosition();
	const ref = useRef<HTMLDivElement>(null);

	const draw = useCallback(
		(frame: number) => {
			const el = ref.current;
			const scrollable = scrollableRef.current;
			if (!el || !scrollable) {
				return;
			}

			el.style.transform = getTimelineSliderTransform({
				durationInFrames: videoConfig.durationInFrames,
				frame,
				scrollLeft: scrollable.scrollLeft,
				width: timelineWidth,
			});
		},
		[timelineWidth, videoConfig.durationInFrames, scrollableRef],
	);

	useLayoutEffect(() => {
		draw(timelinePosition);
	}, [draw, timelinePosition]);

	useLayoutEffect(() => {
		const scrollable = scrollableRef.current;
		if (!scrollable) {
			return;
		}

		// Read the frame imperatively on scroll: during edge auto-scrolling, the
		// scroll event can fire before React has committed the seek, and drawing
		// with the stale `timelinePosition` closure makes the playhead flicker.
		const onScroll = () => draw(getCurrentFrame());
		scrollable.addEventListener('scroll', onScroll);
		return () => {
			scrollable.removeEventListener('scroll', onScroll);
		};
	}, [draw, getCurrentFrame, scrollableRef]);

	useImperativeHandle(redrawTimelineSliderFast, () => {
		return {
			draw: (frame, width?: number) => {
				const {current} = ref;
				if (!current) {
					throw new Error('unexpectedly did not have ref to timelineslider');
				}

				current.style.transform = getTimelineSliderTransform({
					durationInFrames: getCurrentDuration(),
					frame,
					scrollLeft: scrollableRef.current?.scrollLeft ?? 0,
					width: width ?? timelineWidth,
				});
			},
		};
	}, [timelineWidth, getCurrentDuration, scrollableRef]);

	return (
		<div style={clippingContainer}>
			<div ref={ref} style={slider}>
				<div style={line} />
				<TimelineSliderHandle />
			</div>
		</div>
	);
};
