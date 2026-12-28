import {useCurrentFrame} from 'remotion';

// Extend the clip past the viewport to isolate bitmap sampling from edge coverage.
const RotatedBitmap = () => {
	const frame = useCurrentFrame();
	const fitted = frame >= 3;
	const bitmap = (
		<canvas
			ref={(canvas) => {
				if (!canvas) return;
				const g = canvas.getContext('2d')!;
				g.fillStyle = '#409afa';
				g.fillRect(0, 0, canvas.width, canvas.height);
				g.fillStyle = '#ef417a';
				// Frame 5 starts at the first visible source column of frame 3.
				for (let x = frame === 5 ? -20 : 0; x < canvas.width; x += 7)
					g.fillRect(x, 0, 3, 160);
			}}
			width={frame === 3 || frame === 7 ? 200 : 160}
			height={160}
			style={{
				position: 'absolute',
				inset: 0,
				width: '100%',
				height: '100%',
				objectFit:
					frame === 3 || frame === 7
						? 'cover'
						: frame === 4
							? 'contain'
							: 'fill',
			}}
		/>
	);
	return (
		<div
			style={{
				position: 'absolute',
				left: frame === 2 ? -8.5 : -8,
				top: frame === 2 ? -8.5 : -8,
				width: 80,
				height: 80,
				overflow: 'hidden',
				borderRadius: fitted ? 8 : 0,
				transform: 'rotate(9deg)',
			}}
		>
			{frame === 7 ? (
				<div
					style={{
						position: 'absolute',
						top: 0,
						left: -10,
						width: 100,
						height: 80,
					}}
				>
					{bitmap}
				</div>
			) : (
				bitmap
			)}
			{frame !== 0 && !fitted ? (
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
	durationInFrames: 8,
	fps: 30,
	component: RotatedBitmap,
};
