import {linearTiming, TransitionSeries} from '@remotion/transitions';
import {fade} from '@remotion/transitions/fade';
import {slide} from '@remotion/transitions/slide';
import {wipe} from '@remotion/transitions/wipe';
import React from 'react';
import {BuildingScene} from '../transitions/TransitionScenes';

const presentations = {
	fade: () => fade(),
	slide: () => slide(),
	wipe: () => wipe(),
};

export const TransitionSeriesEnterExitDemoComp: React.FC<{
	readonly presentation: string;
}> = ({presentation}) => {
	const getPresentation =
		presentations[presentation as keyof typeof presentations] ??
		presentations.slide;

	return (
		<TransitionSeries>
			<TransitionSeries.Sequence durationInFrames={40}>
				<BuildingScene />
			</TransitionSeries.Sequence>
			<TransitionSeries.Transition
				timing={linearTiming({durationInFrames: 20})}
				presentation={getPresentation()}
			/>
		</TransitionSeries>
	);
};
