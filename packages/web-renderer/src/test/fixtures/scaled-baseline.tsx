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
						transform: [
							undefined,
							undefined,
							'translateY(0.25px)',
							'translateX(0.25px)',
							'translate(0.5px,-0.25px)',
						][frame],
						...(frame > 0
							? {
									backgroundImage:
										frame === 1
											? 'linear-gradient(90deg,red,red)'
											: frame === 3
												? 'linear-gradient(90deg,red 48px,blue 48px)'
												: 'linear-gradient(180deg,red 30px,blue 30px)',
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
	durationInFrames: 5,
	component: Component,
} as const;
