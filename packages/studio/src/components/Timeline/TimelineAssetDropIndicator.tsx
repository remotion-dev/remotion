import React, {useContext, useImperativeHandle, useRef} from 'react';
import {Internals} from 'remotion';
import {RULER_COLOR} from '../../helpers/colors';
import {getXPositionOfItemInTimelineImperatively} from '../../helpers/get-left-of-timeline-slider';
import {useTimelineRefs} from './timeline-refs';
import {TimelineWidthContext} from './TimelineWidthProvider';

const indicator: React.CSSProperties = {
	backgroundColor: RULER_COLOR,
	bottom: 0,
	pointerEvents: 'none',
	position: 'absolute',
	top: 0,
	width: 1,
	zIndex: 10,
};

export const TimelineAssetDropIndicator: React.FC = () => {
	const {sliderAreaRef, updateAssetDropFrame} = useTimelineRefs();
	const ref = useRef<HTMLDivElement>(null);
	const timelineWidth = useContext(TimelineWidthContext);
	const videoConfig = Internals.useUnsafeVideoConfig();

	useImperativeHandle(
		updateAssetDropFrame,
		() => (frame) => {
			const line = ref.current;
			if (!line) {
				return;
			}

			if (frame === null || timelineWidth === null || videoConfig === null) {
				if (!line.hidden) {
					line.hidden = true;
				}

				return;
			}

			const left = getXPositionOfItemInTimelineImperatively(
				frame,
				videoConfig.durationInFrames,
				sliderAreaRef.current?.clientWidth ?? timelineWidth,
			);
			line.style.transform = `translateX(${left - 0.5}px)`;
			line.hidden = false;
		},
		[sliderAreaRef, timelineWidth, videoConfig],
	);

	return (
		<div
			ref={ref}
			hidden
			data-timeline-asset-drop-indicator="true"
			style={indicator}
		/>
	);
};
