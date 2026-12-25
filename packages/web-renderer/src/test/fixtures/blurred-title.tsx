import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Title = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{background: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					left: 12 + frame * 1.375,
					top: 50,
					width: 230,
					font: 'bold 40px/80px Arial',
					textAlign: 'center',
					color: 'transparent',
					backgroundImage: 'linear-gradient(105deg,#ffbb40,#ed4290)',
					backgroundClip: 'text',
					filter: 'blur(' + Math.floor((7 - frame) / 2) + 'px)',
				}}
			>
				New day
			</div>
		</AbsoluteFill>
	);
};

export const blurredTitle = {
	id: 'BlurredTitle',
	component: Title,
	width: 264,
	height: 180,
	durationInFrames: 8,
	fps: 30,
} as const;
