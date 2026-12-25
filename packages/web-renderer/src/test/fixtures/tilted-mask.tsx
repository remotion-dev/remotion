import {useCurrentFrame} from 'remotion';

const TiltedMask = () => {
	const frame = useCurrentFrame();
	return (
		<div
			style={{
				position: 'relative',
				width: 320,
				height: 180,
				background: 'white',
				perspective: 600,
				perspectiveOrigin: '0 0',
			}}
		>
			<div
				style={{
					position: 'absolute',
					left: 24,
					top: 16,
					width: frame === 4 ? 0 : 160,
					height: frame === 3 ? 'auto' : 80,
					outline: frame >= 3 ? '0px solid transparent' : undefined,
					display: frame === 5 ? 'none' : 'block',
					background: 'navy',
					transformOrigin: '0 0',
					transform: 'translateZ(150px) rotateY(28deg)',
					maskImage: 'linear-gradient(to right,black 50%,transparent 50%)',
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
				{frame === 2 ? null : (
					<div
						style={{
							position: 'absolute',
							left: frame === 1 ? -17920 : 17920,
							top: 0,
							width: 32,
							height: 32,
							backgroundColor: 'orange',
						}}
					/>
				)}
			</div>
		</div>
	);
};

export const tiltedMask = {
	id: 'tilted-mask',
	width: 320,
	height: 180,
	fps: 30,
	durationInFrames: 6,
	component: TiltedMask,
} as const;
