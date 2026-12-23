import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Panel = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					left: 78.375 + (frame % 3) * 1.25,
					top: 48.625,
					width: 160,
					height: 144,
					boxSizing: 'border-box',
					border: '4px solid white',
					overflow: 'hidden',
					transform: 'scale(' + [1.25, 1.5, 0.75][frame % 3] + ')',
				}}
			>
				{frame === 3 ? (
					<div
						style={{
							position: 'absolute',
							left: 0,
							top: 0,
							width: 152.5,
							height: 136.5,
							backgroundImage:
								'linear-gradient(90deg, #863ce8 80px, teal 80px)',
						}}
					/>
				) : (
					<AbsoluteFill style={{backgroundColor: '#863ce8'}} />
				)}
			</div>
		</AbsoluteFill>
	);
};

export const scaledBorder = {
	id: 'scaled-border',
	width: 320,
	height: 240,
	fps: 30,
	durationInFrames: 4,
	component: Panel,
} as const;
