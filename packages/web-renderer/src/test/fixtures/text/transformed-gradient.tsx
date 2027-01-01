import {useCurrentFrame} from 'remotion';

const TransformedGradient = () => {
	const transform = useCurrentFrame() === 0 ? 'rotate(-9deg)' : 'skewX(-15deg)';
	return (
		<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					left: 38,
					top: 36,
					width: 551,
					font: 'bold 56px/100px Arial',
					whiteSpace: 'nowrap',
					backgroundImage: 'linear-gradient(105deg,#ffbb40,#ed4290)',
					backgroundClip: 'text',
					color: 'transparent',
					transform,
				}}
			>
				New beginnings
			</div>
		</div>
	);
};

export const transformedGradient = {
	id: 'transformed-gradient',
	component: TransformedGradient,
	width: 640,
	height: 184,
	fps: 30,
	durationInFrames: 2,
};
