import {linearTiming, TransitionSeries} from '@remotion/transitions';
import {bookFlip} from '@remotion/transitions/book-flip';
import React from 'react';
import {AbsoluteFill} from 'remotion';
import {BuildingScene, LandscapeScene} from './TransitionScenes';

export const BookFlipTransitionPreview: React.FC = () => {
	return (
		<AbsoluteFill style={{containerType: 'size'}}>
			<TransitionSeries>
				<TransitionSeries.Sequence durationInFrames={60}>
					<BuildingScene />
				</TransitionSeries.Sequence>
				<TransitionSeries.Transition
					presentation={bookFlip({})}
					timing={linearTiming({durationInFrames: 30})}
				/>
				<TransitionSeries.Sequence durationInFrames={60}>
					<LandscapeScene />
				</TransitionSeries.Sequence>
			</TransitionSeries>
		</AbsoluteFill>
	);
};
