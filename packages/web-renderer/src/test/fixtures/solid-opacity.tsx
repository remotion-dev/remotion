import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {ScaledOpacityPanel} from './scaled-opacity';

const colors = [
	'blue',
	'black',
	'red',
	'white',
	'green',
	'#1454dd',
	'#020202',
	'#030303',
	'#fefefe',
	'#ddd',
];
export const fillOpacities = [
	0.1, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 0.75, 0.9, 0.99, 1,
];

const backdrops = [
	'white',
	'#1454dd',
	'black',
	'#666',
	'#fefefe',
	'#010101',
	'#9a34ff',
	'white',
];

const SolidOpacity = ({grouped}: {readonly grouped: boolean | null}) => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: backdrops[frame]}}>
			{fillOpacities.map((opacity, row) =>
				colors.map((backgroundColor, column) => (
					<div
						key={backgroundColor + opacity}
						style={{
							position: 'absolute',
							left: column * 16 + (frame === backdrops.length - 1 ? 0.6 : 0),
							top: row * 16,
							width: 16,
							height: 16,
							backgroundColor: grouped ? undefined : backgroundColor,
							opacity,
						}}
					>
						{grouped ? (
							<>
								<AbsoluteFill style={{backgroundColor}} />
								<div
									style={{
										position: 'absolute',
										inset: 4,
										backgroundColor: 'red',
									}}
								/>
							</>
						) : null}
					</div>
				)),
			)}
		</AbsoluteFill>
	);
};

export const solidOpacity = {
	id: 'solid-opacity',
	width: 160,
	height: fillOpacities.length * 16,
	fps: 30,
	durationInFrames: backdrops.length,
	component: () => <SolidOpacity grouped={false} />,
} as const;

export const groupedOpacity = {
	...solidOpacity,
	id: 'grouped-solid-opacity',
	component: () => <SolidOpacity grouped />,
} as const;

const WrappedOpacity = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: backdrops[frame]}}>
			{fillOpacities.map((opacity, row) =>
				colors.map((color, column) => (
					<div
						key={color + opacity}
						style={{
							position: 'absolute',
							left: column * 16 + (frame === backdrops.length - 1 ? 0.6 : 0),
							top: row * 16,
							width: 16,
							height: 16,
							opacity,
						}}
					>
						<div
							style={{
								width: 16,
								height: 16,
								backgroundColor: column % 2 ? 'rgba(17,25,120,0.4)' : color,
							}}
						/>
					</div>
				)),
			)}
			<div
				style={{
					position: 'absolute',
					left: 0,
					top: 0,
					width: 4,
					height: 4,
					backgroundColor: 'red',
				}}
			/>
		</AbsoluteFill>
	);
};

export const wrappedOpacity = {
	...solidOpacity,
	id: 'wrapped-opacity',
	component: WrappedOpacity,
} as const;

export const opacityGroup = {
	id: 'opacity-group-and-leaf',
	width: 160,
	height: 160,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: 'absolute',
					width: 48,
					height: 48,
					opacity: 0.4,
					backgroundColor: 'blue',
				}}
			/>
			<div
				style={{
					position: 'absolute',
					left: 64,
					opacity: 0.4,
					width: 96,
					height: 96,
				}}
			>
				<div
					style={{
						position: 'absolute',
						width: 64,
						height: 64,
						backgroundColor: 'blue',
					}}
				/>
				<div
					style={{
						position: 'absolute',
						left: 32,
						top: 32,
						width: 64,
						height: 64,
						backgroundColor: 'red',
					}}
				/>
			</div>
			<div
				style={{
					position: 'absolute',
					top: 112,
					width: 160,
					height: 48,
					backgroundColor: 'red',
				}}
			/>
		</AbsoluteFill>
	),
} as const;

export const clippedFill = {
	id: 'clipped-fill',
	width: 96,
	height: 48,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: 'absolute',
					width: 48,
					height: 48,
					opacity: 0.4,
					backgroundColor: 'blue',
					overflow: 'hidden',
				}}
			/>
			<div
				style={{
					position: 'absolute',
					left: 48,
					width: 48,
					height: 48,
					backgroundColor: 'red',
				}}
			/>
		</AbsoluteFill>
	),
} as const;

export const outlinedFill = {
	id: 'outlined-fill',
	width: 96,
	height: 48,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: 'absolute',
					width: 96,
					height: 48,
					opacity: 0.4,
					backgroundColor: 'red',
					outline: '10px solid blue',
					outlineOffset: -10,
				}}
			/>
		</AbsoluteFill>
	),
} as const;

const translatedBox = {
	position: 'absolute',
	top: 8,
	width: 32,
	height: 32,
	backgroundColor: 'blue',
	opacity: 0.4,
} as const;
export const translatedOpacity = {
	id: 'translated-opacity',
	width: 416,
	height: 148,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div style={{...translatedBox, left: 8.6}} />
			<div style={{...translatedBox, left: 56, translate: '0.6px 0'}} />
			<div style={{position: 'absolute', left: 104, translate: '0 0.6px'}}>
				<div style={translatedBox} />
			</div>
			<div
				style={{...translatedBox, left: 152, transform: 'translateX(0.6px)'}}
			/>
			<div
				style={{
					position: 'absolute',
					left: 200,
					transform: 'translateY(0.6px)',
				}}
			>
				<div style={translatedBox} />
			</div>
			<div
				style={{
					position: 'absolute',
					left: 296,
					width: 112,
					height: 48,
					backgroundColor: '#176bdd',
				}}
			/>
			{['#fec540', 'transparent', 'rgba(249, 76, 126, 0.7)'].map(
				(backgroundColor, i) => (
					<div
						key={backgroundColor}
						style={{
							position: 'absolute',
							translate: `${240 + 56 * i}px 4px`,
							width: 56,
							height: 40,
							font: 'bold 16px/40px Arial',
							color: i === 0 ? 'black' : 'white',
							backgroundColor,
							opacity: 0.5,
						}}
					>
						Title
					</div>
				),
			)}
			<div
				style={{
					position: 'absolute',
					left: 0,
					top: 48,
					width: 160,
					height: 100,
				}}
			>
				<ScaledOpacityPanel blur={false} />
			</div>
		</AbsoluteFill>
	),
} as const;

export const mixedOpacity = {
	id: 'mixed-opacity',
	width: 96,
	height: 48,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<svg width={96} height={48}>
				<rect width={96} height={48} fill="black" />
			</svg>
			<div
				style={{
					position: 'absolute',
					left: 8,
					top: 8,
					width: 32,
					height: 32,
					backgroundColor: '#1454dd',
					opacity: 0.5,
				}}
			/>
			<div
				style={{
					position: 'absolute',
					left: 56,
					top: 8,
					width: 32,
					height: 32,
					backgroundColor: 'red',
				}}
			/>
		</AbsoluteFill>
	),
} as const;

const NestedFillOpacity = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: frame ? '#1e3559' : 'white'}}>
			{[0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95].map(
				(opacity, index) => (
					<div
						key={opacity}
						style={{
							position: 'absolute',
							left: index * 32,
							top: 0,
							width: 32,
							height: 160,
						}}
					>
						{[false, true].map((hidden) => (
							<div
								key={String(hidden)}
								style={{
									height: 80,
									opacity,
									visibility: hidden ? 'hidden' : undefined,
									backgroundColor: hidden ? 'red' : undefined,
								}}
							>
								<div
									style={{
										backgroundColor: hidden ? 'green' : undefined,
									}}
								>
									<div
										style={{
											visibility: 'visible',
											width: 28,
											height: 72,
											backgroundColor: frame ? '#ef8d25' : 'blue',
										}}
									/>
								</div>
							</div>
						))}
					</div>
				),
			)}
		</AbsoluteFill>
	);
};

export const nestedFillOpacity = {
	id: 'nested-fill-opacity',
	width: 320,
	height: 160,
	fps: 30,
	durationInFrames: 2,
	component: NestedFillOpacity,
} as const;

const CanvasTint = () => {
	const frame = useCurrentFrame();
	const canvas = frame === 0 || frame === 2 || frame === 4;
	return (
		<AbsoluteFill>
			{[0.125, 0.33, 0.5, 0.75].map((alpha) => (
				<div key={alpha} style={{position: 'relative', height: 40}}>
					{canvas ? (
						<canvas
							ref={(node) => {
								if (!node) return;
								const ctx = node.getContext('2d')!;
								ctx.fillStyle = '#3561b4';
								ctx.fillRect(0, 0, 160, 40);
								ctx.fillStyle = '#ffa';
								for (let x = 0; x < 160; x += 4) ctx.fillRect(x, 0, 2, 40);
							}}
							width={160}
							height={40}
							style={{display: 'block'}}
						/>
					) : (
						<AbsoluteFill style={{backgroundColor: '#3561b4'}} />
					)}
					{frame === 3 && <canvas style={{display: 'none'}} />}
					<AbsoluteFill
						style={{
							opacity: frame === 2 ? 0.6 : frame === 4 ? 0.35 : 1,
							backgroundColor: 'rgba(102,34,54,' + alpha + ')',
						}}
					/>
				</div>
			))}
		</AbsoluteFill>
	);
};

export const canvasTint = {
	...solidOpacity,
	id: 'canvas-tint',
	height: 160,
	durationInFrames: 5,
	component: CanvasTint,
} as const;
