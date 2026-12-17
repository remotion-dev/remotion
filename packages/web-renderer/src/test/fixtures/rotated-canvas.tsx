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
	const degrees = [4, -4, 8, 30][frame];
	return (
		<AbsoluteFill style={{backgroundColor: '#f5f7fa'}}>
			<canvas
				ref={(canvas) => {
					const ctx = canvas?.getContext('2d');
					if (!ctx) return;
					ctx.clearRect(0, 0, 320, 180);
					ctx.fillStyle = frame === 1 ? 'rgba(15,40,90,0.5)' : '#10244c';
					ctx.fillRect(0, 0, 320, 180);
					ctx.fillStyle = '#f5be44';
					ctx.fillRect(0, 70, 320, 40);
					ctx.fillStyle = '#a43559';
					ctx.fillRect(140, 0, 40, 180);
				}}
				width={320}
				height={180}
				style={{transform: 'rotate(' + degrees + 'deg)'}}
			/>
		</AbsoluteFill>
	);
};

export const rotatingFullFrameCanvas = {
	id: 'rotating-full-frame-canvas',
	width: 320,
	height: 180,
	fps: 30,
	durationInFrames: 4,
	component: RotatingFullFrameCanvas,
} as const;
