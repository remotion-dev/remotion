import {
	linearTiming,
	springTiming,
	TransitionSeries,
} from '@remotion/transitions';
import {slide} from '@remotion/transitions/slide';
import {zoomBlur} from '@remotion/transitions/zoom-blur';
import React from 'react';
import {Easing, Sequence} from 'remotion';
import {BuildingScene, LandscapeScene} from './TransitionScenes';

export const WebGlTransition: React.FC = () => {
	return (
		<TransitionSeries>
			<TransitionSeries.Sequence durationInFrames={90}>
				<Sequence>
					<BuildingScene />
				</Sequence>
			</TransitionSeries.Sequence>
			<TransitionSeries.Transition
				presentation={zoomBlur({})}
				timing={springTiming({durationInFrames: 40})}
			/>
			<TransitionSeries.Sequence durationInFrames={90}>
				<Sequence>
					<LandscapeScene />
				</Sequence>
			</TransitionSeries.Sequence>
			<TransitionSeries.Transition
				presentation={zoomBlur({})}
				timing={linearTiming({
					durationInFrames: 40,
					easing: Easing.bezier(0.36, 0.53, 0, 1),
				})}
			/>
			<TransitionSeries.Sequence durationInFrames={90}>
				<Sequence>
					<BuildingScene />
				</Sequence>
			</TransitionSeries.Sequence>
			<TransitionSeries.Transition
				presentation={slide({})}
				timing={linearTiming({
					durationInFrames: 40,
					easing: Easing.bezier(0.36, 0.53, 0, 1),
				})}
			/>
			<TransitionSeries.Sequence durationInFrames={90}>
				<Sequence>
					<LandscapeScene />
				</Sequence>
			</TransitionSeries.Sequence>
		</TransitionSeries>
	);
};
