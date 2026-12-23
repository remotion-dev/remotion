import {useCurrentFrame} from 'remotion';

// Extend the clip past the viewport to isolate bitmap sampling from edge coverage.
const RotatedBitmap = () => {
	const frame = useCurrentFrame();
	return (
		<div
			style={{
				position: 'absolute',
				left: frame === 2 ? -8.5 : -8,
				top: frame === 2 ? -8.5 : -8,
				width: 80,
				height: 80,
				overflow: 'hidden',
				transform: 'rotate(9deg)',
			}}
		>
			<canvas
				ref={(canvas) => {
					if (!canvas) return;
					const g = canvas.getContext('2d')!;
					g.fillStyle = '#409afa';
					g.fillRect(0, 0, 160, 160);
					g.fillStyle = '#ef417a';
					for (let x = 0; x < 160; x += 7) g.fillRect(x, 0, 3, 160);
				}}
				width={160}
				height={160}
				style={{position: 'absolute', inset: 0, width: '100%', height: '100%'}}
			/>
			{frame !== 0 ? (
				<div
					style={{
						position: 'absolute',
						left: 4,
						top: 20,
						width: 36,
						height: 12,
						background: 'red',
					}}
				/>
			) : null}
		</div>
	);
};

export const rotatedBitmap = {
	id: 'RotatedBitmap',
	width: 64,
	height: 64,
	durationInFrames: 3,
	fps: 30,
	component: RotatedBitmap,
};
