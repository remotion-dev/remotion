import {useCurrentFrame} from 'remotion';
const TiltedOverlay = () => {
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
						'perspective(180px) rotateY(20deg) scale(' +
						(frame === 0 ? 1.5 : 1.75) +
						')',
				}}
			>
				<canvas
					ref={(canvas) => {
						if (!canvas) return;
						const ctx = canvas.getContext('2d')!;
						ctx.fillStyle = '#114cee';
						for (let x = 16; x < 152; x += 10) ctx.fillRect(x, 16, 3, 64);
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
				<div
					style={{
						position: 'absolute',
						left: 12,
						top: 12,
						width: 52,
						height: 9,
						background: '#fa2000',
					}}
				/>
			</div>
		</div>
	);
};

export const tiltedOverlay = {
	id: 'TiltedOverlay',
	component: TiltedOverlay,
	width: 160,
	height: 112,
	fps: 30,
	durationInFrames: 2,
};
