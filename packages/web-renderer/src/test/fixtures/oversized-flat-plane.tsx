import {AbsoluteFill, useCurrentFrame} from 'remotion';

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

const ZoomedPlane = () => {
	const frame = useCurrentFrame();
	const mask = frame % 2 === 1;
	if (frame === 6 || frame === 7) {
		// The mask creates a backdrop root. Keep the contrast edge inside it.
		// Rounding the child only affects solid regions far from that edge.
		return (
			<AbsoluteFill
				style={{
					backgroundColor: 'white',
					perspective: 600,
					perspectiveOrigin: '0 0',
				}}
			>
				<div
					style={{
						position: 'absolute',
						width: 5000,
						height: 80,
						transform: 'translateZ(300px)',
						transformOrigin: '0 0',
						background: 'linear-gradient(to right,black 80px,white 80px)',
						maskImage: 'linear-gradient(black,black)',
					}}
				>
					<div
						style={{
							position: 'absolute',
							left: 10,
							top: 10,
							width: 4500,
							height: 64,
							borderRadius: frame === 7 ? 8 : 0,
							backdropFilter: 'blur(4px)',
						}}
					/>
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 4) {
		return (
			<AbsoluteFill
				style={{
					backgroundColor: 'white',
					perspective: 600,
					perspectiveOrigin: '0 0',
				}}
			>
				<div
					style={{
						position: 'absolute',
						width: 160,
						height: 180,
						backgroundColor: 'black',
					}}
				/>
				<div
					style={{
						position: 'absolute',
						left: frame >= 8 ? -10 : 10,
						top: 10,
						width: 2500,
						height: 64,
						transform: 'translateZ(300px)',
						transformOrigin: '0 0',
						borderRadius: frame === 9 ? 0 : 8,
						maskImage:
							mask || frame === 8 ? 'linear-gradient(black,black)' : 'none',
						backdropFilter: frame >= 8 ? 'blur(40px)' : 'blur(4px)',
					}}
				/>
			</AbsoluteFill>
		);
	}

	return (
		<AbsoluteFill
			style={{
				backgroundColor: 'white',
				perspective: 600,
				perspectiveOrigin: '0 0',
			}}
		>
			<div
				style={{
					position: 'absolute',
					left: 24,
					top: 16,
					width: 160,
					height: 80,
					backgroundColor: 'navy',
					transformOrigin: '0 0',
					transform: 'translateZ(200px)',
					filter: mask ? 'none' : 'brightness(2)',
					maskImage: mask
						? 'linear-gradient(to right,black 50%,transparent 50%)'
						: 'none',
				}}
			>
				<div
					style={{
						position: 'absolute',
						left: 16,
						top: 16,
						width: 32,
						height: 32,
						backgroundColor: 'red',
					}}
				/>
				{frame < 2 ? (
					<div
						style={{
							position: 'absolute',
							left: -17920,
							top: 0,
							width: 32,
							height: 32,
							backgroundColor: 'orange',
						}}
					/>
				) : null}
			</div>
		</AbsoluteFill>
	);
};

export const zoomedPlane = {
	id: 'zoomed-plane',
	width: 320,
	height: 180,
	fps: 30,
	durationInFrames: 10,
	component: ZoomedPlane,
} as const;
