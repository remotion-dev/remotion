import {AbsoluteFill} from 'remotion';

export const perspectiveHorizon = {
	id: 'perspective-horizon',
	width: 320,
	height: 240,
	durationInFrames: 1,
	fps: 30,
	component: () => (
		<AbsoluteFill
			style={{
				backgroundColor: 'white',
				perspective: 128,
				perspectiveOrigin: '0 0',
			}}
		>
			<div
				style={{
					position: 'absolute',
					left: 192,
					top: 0,
					width: 128,
					height: 480,
					backgroundColor: 'navy',
					transformOrigin: '0 0',
					transform: 'rotateY(90deg)',
				}}
			>
				{/* The child is behind the viewer and must not reduce the visible plane's resolution. */}
				<div
					style={{
						position: 'absolute',
						left: -4096,
						top: 0,
						width: 16,
						height: 16,
						backgroundColor: 'red',
					}}
				/>
			</div>
			{/* A flat child stays behind the camera. An independent plane can return. */}
			{(['flat', 'preserve-3d'] as const).map((transformStyle) => (
				<div
					key={transformStyle}
					style={{
						position: 'absolute',
						left: transformStyle === 'flat' ? 20 : 240,
						top: 40,
						width: 40,
						height: 40,
						transform: 'translateZ(256px)',
						transformStyle,
					}}
				>
					<div
						style={{
							width: 40,
							height: 40,
							backgroundColor: transformStyle === 'flat' ? 'red' : 'lime',
							transform:
								transformStyle === 'flat' ? undefined : 'translateZ(-256px)',
						}}
					/>
				</div>
			))}
		</AbsoluteFill>
	),
} as const;
