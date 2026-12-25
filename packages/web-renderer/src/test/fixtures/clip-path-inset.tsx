import React from 'react';
import {AbsoluteFill, Img, useCurrentFrame, useVideoConfig} from 'remotion';

const Component: React.FC = () => {
	return (
		<AbsoluteFill
			style={{
				justifyContent: 'center',
				alignItems: 'center',
			}}
		>
			<div
				style={{
					width: 150,
					height: 150,
					backgroundColor: 'purple',
					clipPath: 'inset(20px 30px 40px 10px)',
				}}
			/>
		</AbsoluteFill>
	);
};

export const clipPathInset = {
	component: Component,
	id: 'clip-path-inset',
	width: 200,
	height: 200,
	fps: 30,
	durationInFrames: 1,
} as const;

const makeLabel = () => {
	const canvas = document.createElement('canvas');
	canvas.width = 256;
	canvas.height = 128;
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = '#f43';
	ctx.fillRect(48, 32, 128, 64);
	ctx.fillStyle = '#9ff';
	ctx.fillRect(64, 32, 32, 64);
	return canvas.toDataURL();
};

const ScaledInset: React.FC<{readonly background: boolean | null}> = ({
	background,
}) => {
	const src = React.useMemo(makeLabel, []);
	return (
		<AbsoluteFill style={{backgroundColor: '#152344', color: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: 64.375,
					top: 44.75,
					width: 256,
					height: 128,
					transform: 'scale(1.25)',
					clipPath: 'inset(0 32px 0 0 round 16px)',
					font: 'bold 24px Arial',
					textAlign: background ? 'center' : undefined,
					lineHeight: background ? '128px' : undefined,
					backgroundImage: background ? `url(${src})` : undefined,
				}}
			>
				{background ? (
					'Intro'
				) : (
					<>
						<Img
							src={src}
							style={{position: 'absolute', inset: 0, width: 256, height: 128}}
						/>
						<div
							style={{
								position: 'absolute',
								left: 70,
								top: 42,
								font: 'bold 24px Arial',
							}}
						>
							Intro
						</div>
					</>
				)}
			</div>
		</AbsoluteFill>
	);
};

export const scaledInsetLabel = {
	id: 'scaled-inset-label',
	width: 384,
	height: 216,
	fps: 30,
	durationInFrames: 1,
	component: () => <ScaledInset background={null} />,
} as const;

export const scaledInsetBackground = {
	...scaledInsetLabel,
	id: 'scaled-inset-background',
	component: () => <ScaledInset background />,
} as const;

const CanvasWipe = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: '#152344', overflow: 'hidden'}}>
			<div
				style={{
					position: 'absolute',
					left: -64,
					top: -36,
					width: 512,
					height: 288,
					transform: 'scale(1.18)',
					clipPath:
						frame === 0 ? 'inset(0 50% 0 0)' : 'inset(0 50% 0 0 round 19px)',
				}}
			>
				<canvas
					ref={(canvas) => {
						if (!canvas) return;
						const ctx = canvas.getContext('2d')!;
						ctx.clearRect(0, 0, canvas.width, canvas.height);
						for (let i = 0; i < 42; i++) {
							ctx.fillStyle = i % 3 ? '#53d1da' : '#ef476f';
							ctx.fillRect(24 + i * 18, 477, 12, -(180 + i * 7));
						}
					}}
					width={896}
					height={504}
					style={{
						position: 'absolute',
						inset: 0,
						width: '100%',
						height: '100%',
					}}
				/>
			</div>
		</AbsoluteFill>
	);
};

// The viewport cuts off the rounded ends of the moving wipe. Its visible
// portion must sample the same canvas pixels as the straight edge.
export const scaledInsetCanvas = {
	id: 'scaled-inset-canvas',
	width: 384,
	height: 216,
	fps: 30,
	durationInFrames: 2,
	component: CanvasWipe,
} as const;

// At 125%, a 38px right inset puts the visible edge at x=26.5.
const FractionalCanvasWipe = () => {
	const factor = useVideoConfig().width / 48;
	return (
		<AbsoluteFill style={{overflow: 'hidden', background: 'black'}}>
			<div
				style={{
					position: 'absolute',
					width: 80 * factor,
					height: 64 * factor,
					left: -16 * factor,
					top: -16 * factor,
					transform: 'scale(1.25)',
					clipPath: 'inset(0 ' + 38 * factor + 'px 0 0 round 6px)',
				}}
			>
				<canvas
					ref={(el) => {
						if (!el) return;
						const ctx = el.getContext('2d')!;
						ctx.fillStyle = 'white';
						ctx.fillRect(0, 0, 80, 64);
					}}
					width={80}
					height={64}
					style={{
						position: 'absolute',
						inset: 0,
						width: '100%',
						height: '100%',
					}}
				/>
			</div>
		</AbsoluteFill>
	);
};

// A straight canvas clip can discard this half-covered column.
export const fractionalCanvasWipe = {
	id: 'fractional-canvas-wipe',
	width: 48,
	height: 32,
	durationInFrames: 1,
	fps: 30,
	component: FractionalCanvasWipe,
} as const;
