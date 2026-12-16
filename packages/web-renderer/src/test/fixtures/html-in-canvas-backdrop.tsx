import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {
	backdropFilter,
	backdropFilterCases,
	roundedBackdropCases,
} from './backdrop-filter';

export const nativeBackdropCases = [
	...backdropFilterCases,
	...roundedBackdropCases,
].map((scene) => ({
	mode: scene.mode,
	composition: backdropFilter({scene, enabled: true}),
}));

const CanvasBackdrop = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<canvas
				ref={(canvas) => {
					const ctx = canvas?.getContext('2d');
					if (!ctx) return;
					ctx.fillStyle = '#3267ac';
					ctx.fillRect(0, 0, 320, 180);
					ctx.fillStyle = '#b91d75';
					for (let x = 0; x < 320; x += 18) ctx.fillRect(x, 0, 9, 180);
				}}
				width={320}
				height={180}
				style={{
					position: 'absolute',
					borderRadius: 28,
					marginLeft: frame === 1 ? 8 : 0,
					zIndex: frame === 2 ? 1 : 'auto',
				}}
			/>
			<div
				style={{
					position: 'absolute',
					left: 50,
					bottom: 20,
					width: 210,
					height: 44,
					borderRadius: 12,
					backgroundColor: 'rgba(0,0,0,.65)',
					backdropFilter: 'blur(6px)',
				}}
			/>
		</AbsoluteFill>
	);
};

export const canvasBackdrop = {
	id: 'canvas-backdrop',
	width: 320,
	height: 180,
	fps: 30,
	durationInFrames: 3,
	component: CanvasBackdrop,
};
