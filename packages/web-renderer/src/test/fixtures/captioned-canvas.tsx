import {AbsoluteFill, useCurrentFrame} from 'remotion';

const CaptionedCanvas = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					left: 96,
					top: 54,
					width: 448,
					height: 252,
					overflow: 'hidden',
					transform: `scale(${1 + frame * 0.09})`,
				}}
			>
				<canvas
					ref={(el) => {
						if (!el) return;
						const ctx = el.getContext('2d')!;
						ctx.fillStyle = '#ffc150';
						ctx.fillRect(0, 0, 448, 252);
						ctx.fillStyle = '#00aaaa';
						ctx.fillRect(60, 45, 300, 150);
					}}
					width={448}
					height={252}
					style={{display: 'block', objectFit: 'cover'}}
				/>
				<div
					style={{
						position: 'absolute',
						left: 12,
						top: 12,
						color: 'white',
						font: '24px Arial',
					}}
				>
					Title
				</div>
			</div>
		</AbsoluteFill>
	);
};

export const captionedCanvas = {
	id: 'captioned-canvas',
	width: 640,
	height: 360,
	fps: 30,
	durationInFrames: 4,
	component: CaptionedCanvas,
} as const;
