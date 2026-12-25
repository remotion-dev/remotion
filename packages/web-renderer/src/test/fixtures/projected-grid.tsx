import {useCurrentFrame} from 'remotion';

// Leave a margin to separate texture alignment from projected edge coverage.
const ProjectedGrid = () => {
	const frame = useCurrentFrame();
	const tilt = frame >= 2;
	return (
		<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					left: 8.375,
					top: 8.375,
					width: 80,
					height: 48,
					overflow: 'hidden',
					transform: tilt
						? 'perspective(570px) rotateY(20deg)'
						: 'perspective(570px)',
				}}
			>
				{frame === 3 ? (
					<svg width={80} height={48} style={{display: 'block'}}>
						<rect width={80} height={48} fill="red" />
						<rect x={10} width={23} height={48} fill="blue" />
					</svg>
				) : (
					<canvas
						ref={(canvas) => {
							if (!canvas) return;
							const ctx = canvas.getContext('2d')!;
							ctx.fillStyle = '#114cee';
							for (let x = 8; x < 76; x += 5) ctx.fillRect(x, 8, 2, 32);
						}}
						width={80}
						height={48}
						style={{
							position: 'absolute',
							inset: 0,
							width: '100%',
							height: '100%',
							objectFit: frame === 0 ? 'fill' : 'cover',
						}}
					/>
				)}
			</div>
		</div>
	);
};

export const projectedGrid = {
	id: 'ProjectedGrid',
	component: ProjectedGrid,
	width: 96,
	height: 64,
	fps: 30,
	durationInFrames: 4,
};
