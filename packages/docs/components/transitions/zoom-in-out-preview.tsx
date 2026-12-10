import {linearTiming, TransitionSeries} from '@remotion/transitions';
import {zoomInOut} from '@remotion/transitions/zoom-in-out';
import React from 'react';
import {AbsoluteFill} from 'remotion';
import {BuildingScene, LandscapeScene} from './TransitionScenes';

export const ZoomInOutTransitionPreview: React.FC = () => {
	return (
		<AbsoluteFill style={{containerType: 'size'}}>
			<TransitionSeries>
				<TransitionSeries.Sequence durationInFrames={60}>
					<BuildingScene />
				</TransitionSeries.Sequence>
				<TransitionSeries.Transition
					presentation={zoomInOut({})}
					timing={linearTiming({durationInFrames: 30})}
				/>
				<TransitionSeries.Sequence durationInFrames={60}>
					<LandscapeScene />
				</TransitionSeries.Sequence>
			</TransitionSeries>
		</AbsoluteFill>
	);
};
