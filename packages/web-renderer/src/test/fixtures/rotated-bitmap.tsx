import {useCurrentFrame} from 'remotion';

// Extend the clip past the viewport to isolate bitmap sampling from edge coverage.
const RotatedBitmap = () => {
	const frame = useCurrentFrame();
	const fitted = frame >= 3;
	const cover = frame === 3 || frame === 7 || frame === 8 || frame === 9;
	// Match the source columns of the center and right crops in the fill controls.
	const offset = frame === 5 ? 20 : frame === 10 ? 40 : 0;
	const bitmap = (
		<canvas
			ref={(canvas) => {
				if (!canvas) return;
				const g = canvas.getContext('2d')!;
				g.fillStyle = '#409afa';
				g.fillRect(0, 0, canvas.width, canvas.height);
				g.fillStyle = '#ef417a';

				for (let x = -offset; x < canvas.width; x += 7)
					g.fillRect(x, 0, 3, 160);
			}}
			width={cover ? 200 : 160}
			height={160}
			style={{
				position: 'absolute',
				inset: 0,
				width: '100%',
				height: '100%',
				objectPosition:
					frame === 8 ? 'left' : frame === 9 ? 'right' : undefined,
				objectFit: cover ? 'cover' : frame === 4 ? 'contain' : 'fill',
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
	durationInFrames: 11,
	fps: 30,
	component: RotatedBitmap,
};
