import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Caption = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: 20,
					top: 16,
					font: 'bold 36px/48px Arial',
					color: frame % 3 === 1 ? 'rgba(0,0,0,0.5)' : 'transparent',
					WebkitTextStroke: frame % 3 === 2 ? '2px blue' : undefined,
					textShadow: frame < 3 ? '0 40px red' : '0 4px 8px #0008',
				}}
			>
				Video
			</div>
		</AbsoluteFill>
	);
};

export const captionShadow = {
	component: Caption,
	id: 'caption-shadow',
	width: 160,
	height: 120,
	durationInFrames: 6,
	fps: 30,
} as const;
