import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Panel = () => {
	const frame = useCurrentFrame();
	const step = frame % 8;
	const angle = [90, -90, 180, 30, -15, 7, -30, 15][step];
	return (
		<AbsoluteFill style={{backgroundColor: '#102544'}}>
			<div
				style={{
					position: 'absolute',
					left: 108,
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
					left: step < 3 ? 60 : 60 + step * 0.375,
					top: 48,
					width: 144,
					height: 84,
					transform: 'rotate(' + angle + 'deg)',
					backdropFilter: frame < 8 ? 'blur(8px)' : 'brightness(1)',
					backgroundColor: '#15234455',
				}}
			>
				<div
					style={{position: 'absolute', inset: 12, backdropFilter: 'invert(1)'}}
				/>
			</div>
		</AbsoluteFill>
	);
};

export const nestedSpin = {
	id: 'NestedSpin',
	width: 264,
	height: 180,
	durationInFrames: 11,
	fps: 30,
	component: Panel,
} as const;
