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
					borderRadius: frame < 3 ? 28 : 0,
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
					backgroundColor: frame === 5 ? 'transparent' : 'rgba(0,0,0,.65)',
					backdropFilter: 'blur(6px)',
					color: 'white',
					font: 'bold 26px/44px Arial',
					textAlign: 'center',
					whiteSpace: 'nowrap',
				}}
			>
				{frame === 3
					? 'Remotion test'
					: frame >= 4
						? 'Text beyond the panel'
						: null}
			</div>
		</AbsoluteFill>
	);
};

export const canvasBackdrop = {
	id: 'canvas-backdrop',
	width: 320,
	height: 180,
	fps: 30,
	durationInFrames: 6,
	component: CanvasBackdrop,
};
