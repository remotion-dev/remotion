import {
	linearTiming,
	TransitionSeries,
	useTransitionProgress,
} from '@remotion/transitions';
import {slide} from '@remotion/transitions/slide';
import React from 'react';
import {AbsoluteFill, Sequence} from 'remotion';
import {BuildingScene, LandscapeScene} from './TransitionScenes';

export const SceneWithProgress: React.FC<{
	readonly scene: 'building' | 'landscape';
}> = ({scene}) => {
	const {
		entering,
		exiting,
		isInTransitionSeries: isInTransition,
	} = useTransitionProgress();
	if (scene === 'landscape') {
		console.log({entering, exiting, isInTransition});
	}

	return (
		<>
			{scene === 'landscape' ? <LandscapeScene /> : <BuildingScene />}
			<AbsoluteFill
				style={{
					justifyContent: 'center',
					alignItems: 'center',
					fontSize: 80,
					color: 'white',
					textShadow: '0 2px 8px black',
				}}
			>
				{entering.toFixed(2)} {exiting.toFixed(2)} {String(isInTransition)}
			</AbsoluteFill>
		</>
	);
};

export const LandscapeWithProgress: React.FC = () => (
	<SceneWithProgress scene="landscape" />
);

export const BasicTransition: React.FC = () => {
	return (
		<TransitionSeries from={30}>
			<TransitionSeries.Sequence durationInFrames={40}>
				<Sequence>
					<SceneWithProgress scene="building" />
				</Sequence>
			</TransitionSeries.Sequence>
			<TransitionSeries.Transition
				presentation={slide({direction: 'from-bottom'})}
				timing={linearTiming({durationInFrames: 18})}
			/>
			<TransitionSeries.Sequence durationInFrames={30} name="Landscape">
				<LandscapeWithProgress />
			</TransitionSeries.Sequence>
			<TransitionSeries.Transition
				presentation={slide({direction: 'from-bottom'})}
				timing={linearTiming({durationInFrames: 10})}
			/>
			<TransitionSeries.Sequence durationInFrames={256}>
				<SceneWithProgress scene="building" />
			</TransitionSeries.Sequence>
		</TransitionSeries>
	);
};
