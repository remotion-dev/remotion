import {linearTiming, TransitionSeries} from '@remotion/transitions';
import {slide} from '@remotion/transitions/slide';
import React from 'react';
import {Easing, Sequence, useVideoConfig} from 'remotion';
import {BuildingScene, LandscapeScene} from '../transitions/TransitionScenes';
import {HtmlInCanvasDocsVideoFallback} from './HtmlInCanvasDocsVideoFallback';
import {useHtmlInCanvasDocsDemoBranch} from './useHtmlInCanvasDocsDemoBranch';

export const TransitionMotionBlurLiveDemo: React.FC<{
	readonly shutterAngle: number;
}> = ({shutterAngle}) => {
	const {fps} = useVideoConfig();

	return (
		<Sequence playbackRate={0.25}>
			<TransitionSeries>
				<TransitionSeries.Sequence durationInFrames={fps}>
					<BuildingScene />
				</TransitionSeries.Sequence>
				<TransitionSeries.Transition
					presentation={slide({direction: 'from-left'})}
					timing={linearTiming({
						durationInFrames: Math.round((2 / 3) * fps),
						easing: Easing.bezier(0.76, 0, 0.24, 1),
					})}
					motionBlur={{shutterAngle, samples: 16}}
				/>
				<TransitionSeries.Sequence durationInFrames={fps}>
					<LandscapeScene />
				</TransitionSeries.Sequence>
			</TransitionSeries>
		</Sequence>
	);
};

export const TransitionMotionBlurDocsDemo: React.FC = () => {
	const branch = useHtmlInCanvasDocsDemoBranch();

	if (branch === 'pending') {
		return <BuildingScene />;
	}

	if (branch === 'fallback') {
		return (
			<HtmlInCanvasDocsVideoFallback src="https://remotion.media/transitions/previews/transition-motion-blur-ec59e8979149.mp4" />
		);
	}

	return <TransitionMotionBlurLiveDemo shutterAngle={180} />;
};
