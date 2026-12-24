import React, {useEffect, useRef, useState} from 'react';
import {
	AbsoluteFill,
	continueRender,
	delayRender,
	useCurrentFrame,
} from 'remotion';

const Component: React.FC = () => {
	const [handle] = useState(() => delayRender());
	const ref = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		if (!ref.current) return;
		const ctx = ref.current.getContext('2d');
		if (!ctx) return;
		ctx.fillStyle = 'orange';
		ctx.fillRect(0, 0, 50, 50);
		continueRender(handle);
	}, [handle]);

	return (
		<AbsoluteFill
			style={{
				transform: 'rotate(45deg)',
				justifyContent: 'center',
				alignItems: 'center',
			}}
		>
			<canvas
				ref={ref}
				width="50"
				height="50"
				style={{width: '50px', height: '50px'}}
			/>
		</AbsoluteFill>
	);
};

export const rotatedCanvas = {
	component: Component,
	id: 'rotated-canvas',
	width: 100,
	height: 100,
	fps: 30,
	durationInFrames: 100,
} as const;

const RotatingFullFrameCanvas: React.FC = () => {
	const frame = useCurrentFrame();
	const degrees = [4, -4, 8, 30, 4, 4, -4, 8, 4, 4][frame];
	const scale = frame < 4 ? 1 : frame === 7 ? 6 : 2;
	const scaleX = frame === 9 ? 1 : scale;
	const scaleY = frame === 8 ? 1 : scale;
	return (
		<AbsoluteFill style={{backgroundColor: '#f5f7fa'}}>
			<canvas
				ref={(canvas) => {
					const ctx = canvas?.getContext('2d');
					if (!ctx) return;
					ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
					ctx.clearRect(0, 0, 320, 180);
					if (frame === 5) return;
					ctx.fillStyle =
						frame === 1 || frame === 6 ? 'rgba(15,40,90,0.5)' : '#10244c';
					ctx.fillRect(0, 0, 320, 180);
					ctx.fillStyle = '#f5be44';
					ctx.fillRect(0, 70, 320, 40);
					ctx.fillStyle = '#a43559';
					ctx.fillRect(140, 0, 40, 180);
				}}
				width={320 * scaleX}
				height={180 * scaleY}
				style={{
					width: 320,
					height: 180,
					transform: 'rotate(' + degrees + 'deg)',
				}}
			/>
		</AbsoluteFill>
	);
};

export const rotatingFullFrameCanvas = {
	id: 'rotating-full-frame-canvas',
	width: 320,
	height: 180,
	fps: 30,
	durationInFrames: 10,
	component: RotatingFullFrameCanvas,
} as const;

const FractionalCanvasRotation = () => {
	const frame = useCurrentFrame();
	const offset = (frame % 4) / 4;
	const nested = frame >= 4 && frame < 8;
	// Fractional bitmap size with an integral layout origin.
	const fractionalSize = frame === 8;
	const style: React.CSSProperties = {
		position: 'absolute',
		left: -96 + offset,
		top: -112 + offset,
		width: fractionalSize ? 320.25 : 320,
		height: fractionalSize ? 319.75 : 320,
		transform: nested
			? 'translate(0.25px,0.5px) rotate(-90deg)'
			: 'rotate(90deg)',
	};
	const bars = (
		<canvas
			ref={(canvas) => {
				if (!canvas) return;
				const ctx = canvas.getContext('2d')!;
				ctx.fillStyle = '#26387c';
				ctx.fillRect(0, 0, 320, 320);
				ctx.fillStyle = '#ffbb55';
				for (let x = 0; x < 320; x += 12)
					ctx.fillRect(x, 80 + (x % 84), 7, 130);
			}}
			width={320}
			height={320}
			style={nested ? {display: 'block'} : style}
		/>
	);
	return nested ? <div style={style}>{bars}</div> : bars;
};

export const fractionalCanvasRotation = {
	id: 'fractional-canvas-rotation',
	component: FractionalCanvasRotation,
	width: 128,
	height: 96,
	durationInFrames: 9,
	fps: 30,
} as const;
