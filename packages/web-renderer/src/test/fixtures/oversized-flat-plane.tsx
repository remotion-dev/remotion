import {AbsoluteFill} from 'remotion';

export const wideFlatPlane = {
	id: 'wide-flat-plane',
	width: 320,
	height: 64,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill
			style={{backgroundColor: 'white', transformStyle: 'preserve-3d'}}
		>
			<div
				style={{
					position: 'absolute',
					left: 16,
					top: 16,
					width: 1600,
					height: 32,
					transformOrigin: '0 0',
					transform: 'translateZ(1px) scaleX(0.015625)',
					backgroundColor: 'navy',
				}}
			>
				<div
					style={{
						position: 'absolute',
						left: 17920,
						width: 640,
						height: 32,
						backgroundColor: 'cyan',
					}}
				/>
			</div>
		</AbsoluteFill>
	),
} as const;
