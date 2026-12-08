import {linearTiming, TransitionSeries} from '@remotion/transitions';
import {filmBurn} from '@remotion/transitions/film-burn';
import React from 'react';
import {AbsoluteFill} from 'remotion';
import {SceneA, SceneB} from './transition-thumb-scenes';

export const FilmBurnTransitionDoc: React.FC = () => {
	return (
		<AbsoluteFill style={{containerType: 'size'}}>
			<TransitionSeries>
				<TransitionSeries.Sequence durationInFrames={0} >
					<SceneA />
				</TransitionSeries.Sequence>
			</TransitionSeries>
		</AbsoluteFill>
	);
};
