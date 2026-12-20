import {AbsoluteFill} from 'remotion';

export const independentPlane = {
	id: 'independent-plane',
	width: 320,
	height: 120,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill
			style={{backgroundColor: 'white', transformStyle: 'preserve-3d'}}
		>
			<div
				style={{
					position: 'absolute',
					left: 20,
					top: 20,
					width: 1600,
					height: 600,
					transformStyle: 'preserve-3d',
					transformOrigin: '0 0',
					transform: 'translateZ(1px) scale3d(0.015625, 0.125, 1)',
					backgroundColor: 'navy',
				}}
			>
				<div
					style={{
						position: 'absolute',
						left: 4096,
						top: 0,
						width: 640,
						height: 400,
						transform: 'translateZ(1px)',
						backgroundColor: 'cyan',
					}}
				/>
			</div>
		</AbsoluteFill>
	),
} as const;
