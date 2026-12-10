import {LightLeak} from '@remotion/light-leaks';
import {TransitionSeries} from '@remotion/transitions';
import React from 'react';
import {SceneA, SceneB} from '../transitions/TransitionScenes';

export const TransitionSeriesOverlayDemoComp: React.FC<{
	readonly overlayDuration: number;
	readonly offset: number;
}> = ({overlayDuration, offset}) => {
	return (
		<TransitionSeries>
			<TransitionSeries.Sequence durationInFrames={60}>
				<SceneA />
			</TransitionSeries.Sequence>
			<TransitionSeries.Overlay
				durationInFrames={overlayDuration}
				offset={offset}
			>
				<LightLeak />
			</TransitionSeries.Overlay>
			<TransitionSeries.Sequence durationInFrames={60}>
				<SceneB />
			</TransitionSeries.Sequence>
		</TransitionSeries>
	);
};
