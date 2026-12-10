import {LightLeak} from '@remotion/light-leaks';
import {TransitionSeries} from '@remotion/transitions';
import React from 'react';
import {BuildingScene, LandscapeScene} from '../transitions/TransitionScenes';

export const TransitionSeriesOverlayDemoComp: React.FC<{
	readonly overlayDuration: number;
	readonly offset: number;
}> = ({overlayDuration, offset}) => {
	return (
		<TransitionSeries>
			<TransitionSeries.Sequence durationInFrames={60}>
				<BuildingScene />
			</TransitionSeries.Sequence>
			<TransitionSeries.Overlay
				durationInFrames={overlayDuration}
				offset={offset}
			>
				<LightLeak />
			</TransitionSeries.Overlay>
			<TransitionSeries.Sequence durationInFrames={60}>
				<LandscapeScene />
			</TransitionSeries.Sequence>
		</TransitionSeries>
	);
};
