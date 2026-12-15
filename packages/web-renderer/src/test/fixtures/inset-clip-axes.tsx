import {AbsoluteFill} from 'remotion';

export const insetClipAxes = {
	id: 'inset-clip-axes',
	width: 480,
	height: 360,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			{[
				'inset(25%)',
				'inset(25% 25%)',
				'inset(10px 20px 30px)',
				'inset(100%)',
				'inset(0 60%)',
				'inset(50px 0 40px 0)',
				'inset(10%)',
				'inset(75% 0)',
				'inset(0 75% 0 30%)',
			].map((clipPath, index) => (
				<div
					key={clipPath}
					style={{
						position: 'absolute',
						left: (index % 3) * 160 + 16,
						top: Math.floor(index / 3) * 120 + 20,
						width: 128,
						height: 80,
						clipPath,
						backgroundColor: 'blue',
					}}
				>
					{index >= 7 ? (
						<AbsoluteFill style={{backgroundColor: 'red'}} />
					) : null}
				</div>
			))}
		</AbsoluteFill>
	),
} as const;
