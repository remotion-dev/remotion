import {useCurrentFrame} from 'remotion';

export const ScaledOpacityPanel = ({blur}: {readonly blur: boolean}) => (
	<div
		style={{
			position: 'absolute',
			left: 28,
			top: 18,
			width: 104,
			height: 64,
			overflow: 'hidden',
			opacity: 0.75,
			transform: 'scale(1.25)',
			background: 'red',
		}}
	>
		<div style={{position: 'absolute', inset: '0 32px', background: 'blue'}} />
		<div
			style={{
				position: 'absolute',
				inset: 0,
				backdropFilter: blur ? 'blur(4px)' : 'invert(1)',
			}}
		/>
	</div>
);

const ScaledOpacity = () => (
	<div style={{position: 'absolute', inset: 0, background: 'white'}}>
		<ScaledOpacityPanel blur={useCurrentFrame() === 0} />
	</div>
);

export const scaledOpacity = {
	id: 'ScaledOpacity',
	width: 160,
	height: 100,
	durationInFrames: 2,
	fps: 30,
	component: ScaledOpacity,
};
