import {AbsoluteFill, useCurrentFrame} from 'remotion';
const Cards = () => {
	const frame = useCurrentFrame();
	const step = frame % 8;
	const x = 26.25 + step * 1.375;
	const left = frame >= 8 ? Math.round(x) : x;
	return (
		<AbsoluteFill style={{background: '#152344'}}>
			<AbsoluteFill style={{transformStyle: 'preserve-3d'}}>
				<div
					style={{
						position: 'absolute',
						left,
						top: 30,
						width: 158,
						height: 88,
						borderRadius: 16,
						background: '#136ac5',
						transformStyle: 'preserve-3d',
						transform: 'perspective(400px) rotateY(' + (step * 6 - 22) + 'deg)',
					}}
				>
					<div
						style={{
							position: 'absolute',
							left: 36,
							top: 38,
							width: 158,
							height: 88,
							borderRadius: 16,
							background: '#cc3366',
							transform: 'translateZ(26px)',
						}}
					/>
				</div>
			</AbsoluteFill>
		</AbsoluteFill>
	);
};

export const roundedPlanes = {
	id: 'RoundedPlanes',
	component: Cards,
	width: 264,
	height: 180,
	durationInFrames: 16,
	fps: 30,
} as const;
