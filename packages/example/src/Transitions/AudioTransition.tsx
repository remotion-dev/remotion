import {
	TransitionPresentation,
	TransitionPresentationComponentProps,
} from '@remotion/transitions';
import React from 'react';
import {Html5Audio, staticFile} from 'remotion';

export function addSound<T extends Record<string, unknown>>(
	transition: TransitionPresentation<T>,
	src: string,
): TransitionPresentation<T> {
	const {component: Component, props: resultingProps} = transition;

	const C = Component as React.FC<TransitionPresentationComponentProps<T>>;

	const NewComponent: React.FC<TransitionPresentationComponentProps<T>> = (
		p,
	) => {
		return (
			<>
				{p.presentationDirection === 'entering' ? (
					<Html5Audio src={src} />
				) : null}
				<C {...p} />
			</>
		);
	};

	return {
		component: NewComponent,
		props: resultingProps,
	};
}

import {springTiming, TransitionSeries} from '@remotion/transitions';
import {slide} from '@remotion/transitions/slide';
import {wipe} from '@remotion/transitions/wipe';
import {BuildingScene, LandscapeScene} from './TransitionScenes';

export const AudioTransition: React.FC = () => {
	return (
		<TransitionSeries>
			<TransitionSeries.Sequence style={{opacity: 0.5}} durationInFrames={100}>
				<BuildingScene />
			</TransitionSeries.Sequence>
			<TransitionSeries.Transition
				presentation={addSound(
					wipe({direction: 'from-bottom'}),
					staticFile('whip.mp3'),
				)}
				timing={springTiming()}
			/>
			<TransitionSeries.Sequence durationInFrames={100}>
				<LandscapeScene />
			</TransitionSeries.Sequence>
			<TransitionSeries.Transition
				presentation={addSound(
					slide({direction: 'from-bottom'}),
					staticFile('whip.mp3'),
				)}
				timing={springTiming()}
			/>
			<TransitionSeries.Sequence durationInFrames={100}>
				<BuildingScene />
			</TransitionSeries.Sequence>
		</TransitionSeries>
	);
};
