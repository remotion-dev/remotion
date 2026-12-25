import {AbsoluteFill, useCurrentFrame} from 'remotion';

const ConicGradient = () => {
	const angle = useCurrentFrame() * 15;
	return (
		<AbsoluteFill
			style={{
				backgroundColor: '#10162b',
				display: 'grid',
				gridTemplateColumns: '1fr 1fr',
				gap: 16,
				padding: 16,
			}}
		>
			{(['div', 'section'] as const).map((Box) => (
				<Box
					key={Box}
					style={{
						backgroundImage: `conic-gradient(from ${angle}deg, #3de1bd 40%, #ffbe5c 40% 75%, #6378ff 75%)`,
					}}
				/>
			))}
			<div
				style={{
					backgroundImage: `conic-gradient(from ${angle}deg at 25% 75%, #fc5462 33%, #673bff 33% 66%, #ffbe5c 66%)`,
				}}
			/>
			<section
				style={{
					backgroundImage: `conic-gradient(from ${angle}deg at 50% 50%, #ffbe5c 25%, transparent 25% 50%, #ffbe5c 50% 75%, transparent 75%)`,
					backgroundSize: '32px 32px',
				}}
			/>
		</AbsoluteFill>
	);
};

export const conicGradient = {
	id: 'conic-gradient',
	component: ConicGradient,
	width: 304,
	height: 304,
	fps: 24,
	durationInFrames: 24,
} as const;
