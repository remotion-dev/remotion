import {linearTiming, TransitionSeries} from '@remotion/transitions';
import {fade} from '@remotion/transitions/fade';
import {slide} from '@remotion/transitions/slide';
import {wipe} from '@remotion/transitions/wipe';
import React from 'react';
import {BuildingScene, LandscapeScene} from '../transitions/TransitionScenes';

const presentations = {
	fade: () => fade(),
	slide: () => slide(),
	wipe: () => wipe(),
};

export const TransitionSeriesTransitionDemoComp: React.FC<{
	readonly presentation: string;
	readonly transitionDuration: number;
}> = ({presentation, transitionDuration}) => {
	const getPresentation =
		presentations[presentation as keyof typeof presentations] ??
		presentations.fade;

	return (
		<TransitionSeries>
			<TransitionSeries.Sequence durationInFrames={60}>
				<BuildingScene />
			</TransitionSeries.Sequence>
			<TransitionSeries.Transition
				timing={linearTiming({durationInFrames: transitionDuration})}
				presentation={getPresentation()}
			/>
			<TransitionSeries.Sequence durationInFrames={60}>
				<LandscapeScene />
			</TransitionSeries.Sequence>
			<TransitionSeries.Transition
				timing={linearTiming({durationInFrames: transitionDuration})}
				presentation={getPresentation()}
			/>
			<TransitionSeries.Sequence durationInFrames={60}>
				<BuildingScene />
			</TransitionSeries.Sequence>
		</TransitionSeries>
	);
};
