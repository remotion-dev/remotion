const CoverZoom = () => (
	<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
		<div
			style={{
				position: 'absolute',
				left: 20,
				top: 12,
				width: 24,
				height: 40,
				overflow: 'hidden',
				transform: 'scale(1.1)',
			}}
		>
			<canvas
				ref={(canvas) => {
					if (!canvas) return;
					const ctx = canvas.getContext('2d')!;
					ctx.fillStyle = 'white';
					ctx.fillRect(0, 0, 80, 40);
				}}
				width={80}
				height={40}
				style={{
					display: 'block',
					width: '100%',
					height: '100%',
					objectFit: 'cover',
				}}
			/>
		</div>
	</div>
);

export const coverZoom = {
	id: 'CoverZoom',
	width: 64,
	height: 64,
	durationInFrames: 1,
	fps: 30,
	component: CoverZoom,
};
