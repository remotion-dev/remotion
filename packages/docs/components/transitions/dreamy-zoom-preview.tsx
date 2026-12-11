import {linearTiming, TransitionSeries} from '@remotion/transitions';
import {dreamyZoom} from '@remotion/transitions/dreamy-zoom';
import React from 'react';
import {AbsoluteFill} from 'remotion';
import {BuildingScene, LandscapeScene} from './TransitionScenes';

export const DreamyZoomTransitionPreview: React.FC = () => {
	return (
		<AbsoluteFill style={{containerType: 'size'}}>
			<TransitionSeries>
				<TransitionSeries.Sequence durationInFrames={60}>
					<BuildingScene />
				</TransitionSeries.Sequence>
				<TransitionSeries.Transition
					presentation={dreamyZoom({})}
					timing={linearTiming({durationInFrames: 30})}
				/>
				<TransitionSeries.Sequence durationInFrames={60}>
					<LandscapeScene />
				</TransitionSeries.Sequence>
			</TransitionSeries>
		</AbsoluteFill>
	);
};
