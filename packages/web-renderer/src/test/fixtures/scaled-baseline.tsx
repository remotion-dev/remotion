import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Component = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			{Array.from({length: 16}, (_, i) => (
				<div
					key={i}
					style={{
						position: 'absolute',
						left: (i % 4) * 140,
						top: Math.floor(i / 4) * 60 + (i % 4) / 4,
						width: 140,
						height: 60,
						display: 'flex',
						alignItems: 'center',
						font: 'bold ' + [16, 22, 31, 36][Math.floor(i / 4)] + 'px Arial',
						...(frame === 1
							? {
									backgroundImage: 'linear-gradient(90deg,red,red)',
									backgroundClip: 'text',
									color: 'transparent',
								}
							: {color: 'red'}),
					}}
				>
					HELLO
				</div>
			))}
		</AbsoluteFill>
	);
};

export const scaledBaseline = {
	width: 560,
	height: 240,
	id: 'scaled-baseline',
	fps: 30,
	durationInFrames: 2,
	component: Component,
} as const;
