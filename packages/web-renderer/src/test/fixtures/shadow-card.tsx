import {AbsoluteFill, useCurrentFrame} from 'remotion';
const shadows = [
	'0 4px 12px rgba(0,0,0,.3)',
	'inset 0 2px 5px #252525',
	'0 4px 12px #1118,inset 0 2px 5px #252525',
];
const Card = () => {
	const frame = useCurrentFrame();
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
					borderRadius: 12,
					boxShadow: shadows[Math.floor(frame / 2) % shadows.length],
					transform:
						frame >= shadows.length * 2 ? 'translateX(20px)' : undefined,
					opacity: frame % 2 === 0 ? 1 : 0.5,
				}}
			/>
		</AbsoluteFill>
	);
};

export const shadowCard = {
	id: 'shadow-card',
	width: 172,
	height: 128,
	fps: 30,
	durationInFrames: shadows.length * 4,
	component: Card,
} as const;
