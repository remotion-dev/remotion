import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Component = () => {
	const frame = useCurrentFrame();
	const stripe = frame === 3 ? '#f558' : '#fff';
	return (
		<AbsoluteFill
			style={{
				backgroundColor: '#172538',
				padding: 12,
				display: 'grid',
				gridTemplateRows: '1fr 1fr',
				gridTemplateColumns: '1fr 1fr',
				gap: 12,
			}}
		>
			<div
				style={{
					backgroundImage:
						'repeating-linear-gradient(35deg, #f05 0 9px, #48e 9px 18px)',
					backgroundPositionX: frame === 0 ? 0 : 5,
					backgroundRepeat: frame === 2 ? 'repeat' : 'no-repeat',
				}}
			/>
			<div
				style={{
					backgroundImage:
						'repeating-radial-gradient(circle at 30% 50%, #50dec9 0 6px, transparent 6px 12px)',
					transform: frame === 2 ? 'scale(0.5)' : 'none',
					transformOrigin: 'top left',
					outline: frame === 1 ? '4px solid #50dec9' : 'none',
				}}
			/>
			<div
				style={{
					backgroundOrigin: frame === 2 ? 'border-box' : 'padding-box',
					border: frame === 2 ? '4px solid #fc3' : 'none',
					backgroundImage:
						'repeating-conic-gradient(from 20deg, #ffbc54 0deg 15deg, #f15554 15deg 30deg)',
				}}
			/>
			<div
				style={{
					background: `
						repeating-linear-gradient(90deg, ${stripe} 0 3px, transparent 3px 12px) 5px 2px / 54px 54px space,
						repeating-linear-gradient(0deg, ${stripe} 0 3px, transparent 3px 12px) 5px 2px / 54px 54px space #263c61`,
				}}
			/>
		</AbsoluteFill>
	);
};

export const repeatingGradients = {
	id: 'repeating-gradients',
	component: Component,
	width: 360,
	height: 240,
	fps: 30,
	durationInFrames: 4,
} as const;
