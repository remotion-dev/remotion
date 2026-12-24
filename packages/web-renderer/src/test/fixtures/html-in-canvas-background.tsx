import {AbsoluteFill} from 'remotion';

const Component = ({src}: {readonly src: string}) => (
	<AbsoluteFill style={{backgroundColor: 'gold'}}>
		<AbsoluteFill
			style={{
				backgroundImage: `linear-gradient(to right, transparent 50%, navy 50%), url("${src}")`,
				backgroundSize: 'auto, 32px 16px',
				imageRendering: 'pixelated',
			}}
		/>
	</AbsoluteFill>
);

export const htmlInCanvasBackground = {
	component: Component,
	id: 'html-in-canvas-background',
	width: 320,
	height: 180,
	fps: 30,
	durationInFrames: 1,
	defaultProps: {src: '/mask-linear-gradient(red,blue).png?slow-background'},
} as const;
