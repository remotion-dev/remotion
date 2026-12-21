import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Caption = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: 'black'}}>
			<div
				style={{
					position: 'absolute',
					left: 72,
					top: 68,
					width: 160,
					height: 96,
					color: 'white',
					font: 'bold 32px/40px Arial',
					opacity: [0.25, 0.5, 0.75, 1][frame % 4],
					transform: frame < 4 ? 'rotate(13deg)' : 'rotate(90deg) scale(1.25)',
				}}
			>
				<div>Export</div>
			</div>
		</AbsoluteFill>
	);
};

export const rotatedCaption = {
	id: 'rotated-caption',
	width: 320,
	height: 240,
	fps: 30,
	durationInFrames: 8,
	component: Caption,
} as const;
