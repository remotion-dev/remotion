import {AbsoluteFill, useCurrentFrame} from 'remotion';

const png =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWMQVQn+DwACagGMJ/xI2QAAAABJRU5ErkJggg==';
const Component = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: 'white', gap: 8}}>
			{(['div', 'section'] as const).map((Box) => (
				<Box
					key={Box}
					style={{
						width: 256,
						height: 160,
						backgroundImage: `radial-gradient(circle, #ffce43 7px, transparent 7px), url("${png}")`,
						backgroundSize: '32px 32px, 100% 100%',
						backgroundPosition: `${frame * 2}px ${frame * 2}px, 0 0`,
						backgroundRepeat: 'repeat, no-repeat',
					}}
				/>
			))}
		</AbsoluteFill>
	);
};

export const radialLayer = {
	id: 'radial-layer',
	component: Component,
	width: 256,
	height: 328,
	fps: 30,
	durationInFrames: 16,
} as const;

const RadialDetail = () => {
	const frame = useCurrentFrame();
	const size = frame === 0 ? 512 : 10000;
	return (
		<AbsoluteFill style={{background: '#152453'}}>
			{[20, size - 10].map((center) => (
				<div
					key={center}
					style={{
						width: 100,
						height: 100,
						backgroundImage: `radial-gradient(circle 10px at ${center}px ${center}px, red 10px, blue 10px)`,
						backgroundSize: `${size}px ${size}px`,
						backgroundPosition: '20px 20px',
						backgroundRepeat: 'repeat',
					}}
				/>
			))}
			<div
				style={{
					width: 100,
					height: 100,
					boxSizing: 'border-box',
					border: '10px solid transparent',
					backgroundImage:
						'radial-gradient(circle 8px at 20% 20%, red 8px, blue 8px)',
					backgroundOrigin:
						frame === 0 ? 'border-box, padding-box' : 'border-box',
				}}
			/>
		</AbsoluteFill>
	);
};

export const radialDetail = {
	...radialLayer,
	id: 'radial-detail',
	durationInFrames: 2,
	component: RadialDetail,
} as const;
