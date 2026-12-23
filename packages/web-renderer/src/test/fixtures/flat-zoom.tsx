import {useCurrentFrame} from 'remotion';

const FlatZoom = () => {
	const frame = useCurrentFrame();
	return (
		<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					left: 40,
					top: 32,
					width: 80,
					height: 48,
					overflow: 'hidden',
					transform:
						'perspective(570px) scale(' + (frame === 0 ? 1.2 : 1.4) + ')',
				}}
			>
				<canvas
					ref={(canvas) => {
						if (!canvas) return;
						const ctx = canvas.getContext('2d')!;
						ctx.fillStyle = 'blue';
						for (let x = 20; x < 140; x += 10) ctx.fillRect(x, 16, 4, 64);
					}}
					width={160}
					height={96}
					style={{
						position: 'absolute',
						inset: 0,
						width: '100%',
						height: '100%',
					}}
				/>
			</div>
		</div>
	);
};

export const flatZoom = {
	id: 'FlatZoom',
	component: FlatZoom,
	width: 160,
	height: 112,
	fps: 30,
	durationInFrames: 2,
};
