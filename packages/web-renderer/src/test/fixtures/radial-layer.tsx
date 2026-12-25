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
