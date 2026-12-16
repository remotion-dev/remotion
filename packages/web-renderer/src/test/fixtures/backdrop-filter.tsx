import type {CSSProperties} from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';

export const backdropFilterCases = [
	{mode: 'card4', filter: 'blur(4px)'},
	{mode: 'card12', filter: 'blur(12px)'},
	{mode: 'cross5', filter: 'blur(5px)'},
	{mode: 'cross24', filter: 'blur(24px)'},
	{mode: 'visibility', filter: 'blur(8px)'},
] as const;

export const roundedBackdropCases = [
	{mode: 'cardRounded', filter: 'blur(12px)', radius: 16, tint: '#ffffff40'},
	{mode: 'cardDark', filter: 'blur(4px)', radius: 12, tint: '#12192b80'},
	{mode: 'crossRounded', filter: 'blur(24px)', radius: 16, tint: 'transparent'},
	{
		mode: 'crossWideRadius',
		filter: 'blur(24px)',
		radius: 28,
		tint: 'transparent',
	},
] as const;
type BackdropCase =
	| (typeof backdropFilterCases)[number]
	| (typeof roundedBackdropCases)[number];

const Chart = ({mode}: {readonly mode: BackdropCase['mode']}) => {
	const frame = useCurrentFrame();
	if (mode.startsWith('card'))
		return (
			<>
				<div
					style={{
						position: 'absolute',
						left: 12 + frame * 24,
						top: 22,
						width: 132,
						height: 84,
						backgroundColor: '#ee6633',
					}}
				/>
				<div
					style={{
						position: 'absolute',
						left: 104,
						top: 52 - frame * 10,
						width: 50,
						height: 82,
						backgroundColor: '#5cf9dd',
					}}
				/>
			</>
		);
	return (
		<>
			<div
				style={{
					position: 'absolute',
					left: 70 + frame * 9,
					top: 0,
					bottom: 0,
					width: 52,
					backgroundColor: '#588ac0',
				}}
			/>
			<div
				style={{
					position: 'absolute',
					left: 20,
					top: 49 + frame * 13,
					height: 25,
					width: 140,
					backgroundColor: '#e6b246',
				}}
			/>
		</>
	);
};

export const backdropFilter = ({
	scene,
	enabled,
}: {
	scene: BackdropCase;
	enabled: boolean;
}) => {
	const Component = () => {
		const frame = useCurrentFrame();
		const style: CSSProperties = {
			position: 'absolute',
			left: 42,
			top: 37,
			width: 106,
			height: 65,
			borderRadius: 'radius' in scene ? scene.radius : 0,
			backdropFilter: enabled ? scene.filter : 'none',
			WebkitBackdropFilter: enabled ? scene.filter : 'none',
		};
		if (scene.mode.startsWith('card')) {
			style.left = 24;
			style.top = 21;
			style.width = 151;
			style.height = 94;
			style.backgroundColor = 'tint' in scene ? scene.tint : '#ffffff40';
		}

		const overlay = (
			<div
				style={style}
				className={
					scene.mode === 'visibility' && frame === 0
						? 'hidden-blur-panel'
						: undefined
				}
			>
				{scene.mode.startsWith('card') ? (
					<div
						style={{
							position: 'absolute',
							left: 10,
							top: 10,
							width: 18,
							height: 18,
							backgroundColor: '#ffffff',
						}}
					/>
				) : null}
			</div>
		);
		return (
			<AbsoluteFill style={{backgroundColor: '#183048'}}>
				<Chart mode={scene.mode} />
				{scene.mode === 'visibility' ? (
					<style>
						{'.hidden-blur-panel { visibility: hidden !important }'}
					</style>
				) : null}
				{overlay}
			</AbsoluteFill>
		);
	};

	return {
		component: Component,
		id: `backdrop-filter-${scene.mode}${enabled ? '' : '-control'}`,
		width: 200,
		height: 140,
		fps: 30,
		durationInFrames: 2,
	} as const;
};

export const filteredParent = {
	id: 'filtered-parent',
	width: 200,
	height: 140,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<div style={{position: 'absolute', inset: 0, backgroundColor: '#183048'}}>
			<div
				style={{
					position: 'absolute',
					left: 80,
					top: 0,
					width: 40,
					height: 140,
					backgroundColor: '#ee6633',
				}}
			/>
			<div style={{position: 'absolute', inset: 0, filter: 'brightness(0.5)'}}>
				<div
					style={{
						position: 'absolute',
						inset: 24,
						backdropFilter: 'blur(4px)',
					}}
				/>
			</div>
		</div>
	),
};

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
