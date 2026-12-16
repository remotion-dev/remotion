import {AbsoluteFill, useCurrentFrame} from 'remotion';
const shadows = [
	'0 4px 12px rgba(0,0,0,.3)',
	'inset 0 2px 5px #252525',
	'0 4px 12px #1118,inset 0 2px 5px #252525',
];
const emptyFrames = shadows.length * 4;
const Card = () => {
	const frame = useCurrentFrame();
	const contentFrame = frame - emptyFrames;
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: 32,
					top: 32,
					width: 108,
					height: 64,
					backgroundColor: '#ff8b56',
					borderRadius: contentFrame === 1 ? 0 : 12,
					font: '20px Arial',
					overflow: contentFrame === 1 ? 'hidden' : 'visible',
					boxShadow:
						contentFrame === 3
							? shadows[2]
							: shadows[Math.floor(frame / 2) % shadows.length],
					transform:
						frame >= shadows.length * 2 ? 'translateX(20px)' : undefined,
					opacity: frame % 2 === 0 ? 1 : 0.5,
				}}
			>
				{contentFrame === 2 ? (
					'Hello'
				) : contentFrame >= 0 ? (
					<div
						style={{
							position: 'absolute',
							left: -8,
							top: 16,
							width: 48,
							height: 24,
							backgroundColor: '#6677bb',
						}}
					/>
				) : null}
			</div>
		</AbsoluteFill>
	);
};

export const shadowCard = {
	id: 'shadow-card',
	width: 172,
	height: 128,
	fps: 30,
	durationInFrames: emptyFrames + 4,
	component: Card,
} as const;
