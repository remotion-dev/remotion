import {AbsoluteFill, useCurrentFrame} from 'remotion';
const Badge = () => {
	const frame = useCurrentFrame();
	const size = frame % 4;
	const circle = frame >= 4;
	return (
		<AbsoluteFill style={{backgroundColor: '#102544'}}>
			<div
				style={{
					position: 'absolute',
					left: 60 + size * 16,
					width: 36,
					top: 0,
					bottom: 0,
					background: 'white',
				}}
			/>
			<div
				style={{
					position: 'absolute',
					left: 0,
					right: 0,
					top: 80,
					height: 36,
					background: '#f45',
				}}
			/>
			<div
				style={{
					position: 'absolute',
					left: circle ? 72 : 24,
					top: circle ? 30 : 54,
					width: circle ? 120 : 216,
					height: circle ? 120 : 72,
					borderRadius: 9999,
					backdropFilter: 'blur(8px)',
					backgroundColor: size % 2 ? '#fff4' : 'transparent',
				}}
			/>
		</AbsoluteFill>
	);
};

export const glassPill = {
	id: 'GlassPill',
	width: 264,
	height: 180,
	durationInFrames: 8,
	fps: 30,
	component: Badge,
} as const;
