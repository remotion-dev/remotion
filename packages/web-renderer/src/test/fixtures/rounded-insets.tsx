import {AbsoluteFill} from 'remotion';

export const roundedInsets = {
	id: 'rounded-insets',
	width: 480,
	height: 240,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			{[
				'inset(8px round 24px)',
				'inset(8px round 25%)',
				'inset(8px round 16px / 8px)',
				'inset(8px round 4px 8px 12px 16px)',
				'inset(8px round 999px)',
				'inset(8px round 12px 4px)',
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
						backgroundColor: index === 5 ? 'transparent' : '#264ee7',
					}}
				>
					{index === 5 ? (
						<AbsoluteFill style={{backgroundColor: 'blue'}} />
					) : null}
				</div>
			))}
		</AbsoluteFill>
	),
} as const;
