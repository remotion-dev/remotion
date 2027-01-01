import {linearTiming, TransitionSeries} from '@remotion/transitions';
import {blurSlide} from '@remotion/transitions/blur-slide';
import React from 'react';
import {AbsoluteFill} from 'remotion';
import {BuildingScene, LandscapeScene} from './TransitionScenes';

export const BlurSlideTransitionPreview: React.FC = () => {
	return (
		<AbsoluteFill style={{containerType: 'size'}}>
			<TransitionSeries>
				<TransitionSeries.Sequence durationInFrames={60}>
					<BuildingScene />
				</TransitionSeries.Sequence>
				<TransitionSeries.Transition
					presentation={blurSlide()}
					timing={linearTiming({durationInFrames: 30})}
				/>
				<TransitionSeries.Sequence durationInFrames={60}>
					<LandscapeScene />
				</TransitionSeries.Sequence>
			</TransitionSeries>
		</AbsoluteFill>
	);
};
