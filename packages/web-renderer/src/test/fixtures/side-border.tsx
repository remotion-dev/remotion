import {AbsoluteFill, useCurrentFrame} from 'remotion';

const SideBorder = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: '#152344'}}>
			{(['Left', 'Top', 'Right', 'Bottom'] as const).map((side, i) => (
				<div
					key={side}
					style={{
						position: 'absolute',
						boxSizing: 'border-box',
						width: 136,
						height: 68,
						left: 12 + (i % 2) * 156 + frame * 1.375,
						top: 10 + Math.floor(i / 2) * 88 + frame * 0.625,
						backgroundColor: i < 2 ? 'transparent' : '#e0f2ff',
						borderRadius: i === 1 || frame === 8 ? 0 : 22,
						[`border${side}`]: '6px solid #ff8899',
					}}
				/>
			))}
		</AbsoluteFill>
	);
};

export const sideBorder = {
	id: 'side-border',
	width: 320,
	height: 184,
	durationInFrames: 9,
	fps: 30,
	component: SideBorder,
} as const;
