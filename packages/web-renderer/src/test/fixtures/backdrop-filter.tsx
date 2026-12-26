import type {CSSProperties} from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';

export const backdropFilterCases = [
	{mode: 'card4', filter: 'blur(4px)'},
	{mode: 'card12', filter: 'blur(12px)'},
	{mode: 'cross5', filter: 'blur(5px)'},
	{mode: 'cross24', filter: 'blur(24px)'},
	{mode: 'visibility', filter: 'blur(8px)'},
] as const;

export const colorBackdropCases = [
	{mode: 'crossBlurPre', filter: 'saturate(1.5) blur(12px)'},
	{mode: 'crossBlurContrast', filter: 'blur(12px) contrast(0.8)'},
	{mode: 'crossBlurNormal', filter: 'blur(12px)'},
	{mode: 'crossBlurSaturation', filter: 'blur(4px) saturate(2)'},
	{mode: 'crossBlurLight', filter: 'blur(4px) brightness(0.5)'},
	{mode: 'crossBlurLarge', filter: 'blur(12px) brightness(0.5)'},
	{mode: 'crossBlurFirst', filter: 'blur(12px) saturate(1.5)'},
	{mode: 'crossBlurLast', filter: 'brightness(0.5) blur(4px)'},
	{mode: 'crossBlurChain', filter: 'saturate(1.5) blur(12px) contrast(0.8)'},
	{
		mode: 'cardBlurDark',
		filter: 'blur(4px) brightness(0.75)',
		radius: 16,
		tint: '#ffffff40',
	},
	{
		mode: 'cardBlurVivid',
		filter: 'blur(12px) saturate(1.5)',
		radius: 16,
		tint: '#ffffff40',
	},
	{mode: 'crossChain', filter: 'contrast(0.8) brightness(1.2) invert(0.25)'},
	{mode: 'crossMixed', filter: 'sepia(0.5) brightness(0.6) hue-rotate(30deg)'},
	{mode: 'crossAlpha', filter: 'brightness(0.5)'},
	{mode: 'crossBrightness', filter: 'brightness(0.5)'},
	{mode: 'crossContrast', filter: 'contrast(1.5)'},
	{mode: 'crossInvert', filter: 'invert(1)'},
	{mode: 'crossGrayscale', filter: 'grayscale(1)'},
	{mode: 'crossHue', filter: 'hue-rotate(90deg)'},
	{mode: 'crossSaturate', filter: 'saturate(2)'},
	{mode: 'crossSepia', filter: 'sepia(0.8)'},
	{mode: 'cardColor', filter: 'brightness(0.75) saturate(1.5)'},
	{
		mode: 'cardColorRounded',
		filter: 'brightness(0.5)',
		radius: 16,
		tint: '#ffffff40',
	},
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
	| (typeof colorBackdropCases)[number]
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
					backgroundColor: mode === 'crossAlpha' ? '#588ac080' : '#588ac0',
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

const borders = [
	'1px solid white',
	'2px solid #ffffff80',
	'4px solid #071642',
	'8px solid transparent',
];
const shadows = [
	'6px 6px black',
	'0 4px 8px #0008',
	'inset 0 0 4px white',
	'0 0 0 2px #fff8',
];

const offsetShadows = [
	'-6px -5px 3px #0009',
	'0 4px 8px -2px #0008',
	'inset 0 2px 3px white, 3px 4px 5px #123a',
	'-2px 3px 4px black, 3px -2px 8px #fff8',
];

const RoundedPanel = ({shadow}: {readonly shadow: boolean}) => {
	const current = useCurrentFrame();
	const frame = current % 16;
	const shadowCases = current < 16 ? shadows : offsetShadows;
	return (
		<AbsoluteFill style={{backgroundColor: '#122848'}}>
			{Array.from({length: 5}, (_, i) => (
				<div
					key={i}
					style={{
						position: 'absolute',
						left: 12 + i * 36,
						width: 16,
						height: '100%',
						backgroundColor: '#e67025',
					}}
				/>
			))}
			<div
				style={{
					position: 'absolute',
					left: 24,
					top: 16,
					right: 24,
					bottom: 16,
					boxSizing: 'border-box',
					borderRadius: 16,
					backgroundColor: frame % 8 < 4 ? 'transparent' : '#ffffff40',
					backdropFilter: frame < 8 ? 'blur(8px)' : 'brightness(0.5)',
					border: shadow ? undefined : borders[frame % 4],
					boxShadow: shadow ? shadowCases[frame % 4] : undefined,
				}}
			/>
		</AbsoluteFill>
	);
};

export const borderedBackdrop = {
	component: () => <RoundedPanel shadow={false} />,
	id: 'bordered-backdrop',
	width: 180,
	height: 120,
	durationInFrames: 16,
	fps: 30,
};

export const shadowedBackdrop = {
	...borderedBackdrop,
	component: () => <RoundedPanel shadow />,
	id: 'shadowed-backdrop',
	durationInFrames: 32,
};

const BackdropCaption = () => {
	const frame = useCurrentFrame();
	const transparent = frame === 1;
	return (
		<AbsoluteFill
			style={{backgroundColor: transparent ? 'transparent' : '#223344'}}
		>
			<div
				style={{
					position: 'absolute',
					left: 24,
					top: 16,
					width: 88,
					height: 44,
					borderRadius: 12,
					backdropFilter: 'brightness(0.5)',
					boxShadow: transparent ? 'none' : '0 4px 8px #0008',
					font: frame === 2 ? 'bold 20px/24px Arial' : 'bold 24px/44px Arial',
					color: 'red',
					whiteSpace: 'pre',
				}}
			>
				{transparent ? 'TEXT' : frame === 2 ? 'A\nB\nC' : 'MMMMMMMM'}
			</div>
		</AbsoluteFill>
	);
};

export const backdropCaption = {
	id: 'backdrop-caption',
	width: 192,
	height: 96,
	durationInFrames: 3,
	fps: 30,
	component: BackdropCaption,
};

const NestedBackdrop = () => {
	const frame = useCurrentFrame();
	const clippedBlur =
		frame === 12 ||
		frame === 16 ||
		frame === 17 ||
		frame === 20 ||
		frame === 21;
	if (frame === 18 || frame === 19) {
		const badge = (
			<div style={{flex: 'none', width: 32, height: 100, background: 'gold'}} />
		);
		return (
			<AbsoluteFill style={{background: '#204060'}}>
				<div
					style={{
						position: 'absolute',
						left: 16,
						top: 4,
						display: 'flex',
						width: 144,
						height: frame === 18 ? 50 : undefined,
						maxHeight: 50,
						backdropFilter: 'invert(1)',
					}}
				>
					{frame === 18 ? (
						<div style={{display: 'flex', maxHeight: 50, width: 32}}>
							{badge}
						</div>
					) : (
						badge
					)}
					<div style={{width: 48, height: 32, backdropFilter: 'invert(1)'}} />
				</div>
			</AbsoluteFill>
		);
	}

	const child = (
		<div
			style={{
				position: 'absolute',
				left:
					frame === 6 || frame === 8 || clippedBlur
						? -16
						: frame === 9
							? 80
							: 32,
				borderRadius: frame >= 10 && !clippedBlur ? 12 : 0,
				top: frame === 21 ? -12 : 24,
				width: 80,
				height: 40,
				backdropFilter: clippedBlur ? 'blur(4px)' : 'invert(1)',
			}}
		>
			{frame === 5 ? (
				<div style={{width: 32, height: 32, backdropFilter: 'invert(1)'}} />
			) : null}
		</div>
	);
	return (
		<AbsoluteFill style={{background: '#204060'}}>
			<div
				style={{
					position: 'absolute',
					left: 84,
					width: 24,
					height: 112,
					background: 'white',
				}}
			/>
			<div
				style={{
					position: 'absolute',
					left: frame === 7 ? 24.375 : 24,
					top: 12,
					width: 144,
					height: 88,
					background:
						frame === 0 || frame === 13
							? 'transparent'
							: frame === 14
								? '#2596ba40'
								: frame === 15
									? '#ff0000bf'
									: '#ff000080',
					backdropFilter: frame === 4 ? 'invert(1)' : 'blur(8px)',
					borderRadius: frame === 3 || frame === 11 ? 20 : 0,
					overflowClipMargin: frame === 17 ? '20px' : undefined,
					overflow:
						frame === 8 || frame === 12 || frame === 16
							? 'hidden'
							: frame === 20
								? 'clip visible'
								: frame === 21
									? 'visible clip'
									: frame === 9 || frame === 17
										? 'clip'
										: 'visible',
				}}
			>
				{frame === 2 ? (
					<div
						style={{
							position: 'absolute',
							left: 16,
							top: 12,
							width: 56,
							height: 52,
							background: 'gold',
						}}
					/>
				) : null}
				{frame === 17 ? (
					<div
						style={{
							position: 'absolute',
							left: -20,
							top: 16,
							width: 12,
							height: 60,
							background: 'gold',
						}}
					/>
				) : null}
				{frame === 1 || frame === 16 ? <div>{child}</div> : child}
			</div>
		</AbsoluteFill>
	);
};

export const nestedBackdrop = {
	id: 'nested-backdrop',
	component: NestedBackdrop,
	width: 188,
	height: 112,
	fps: 30,
	durationInFrames: 22,
} as const;

const MovingBackdrop = () => {
	const frame = useCurrentFrame();
	const offset = frame * 3.25;
	if (frame === 5 || frame === 6) {
		const position = frame === 5 ? 12.25 : 12.625;
		return (
			<AbsoluteFill style={{backgroundColor: '#122848'}}>
				<div
					style={{
						position: 'absolute',
						left: position,
						top: position,
						width: 170,
						height: 110,
						borderRadius: 18,
						backgroundColor: '#ffffff55',
						backdropFilter: 'blur(8px)',
					}}
				>
					<div
						style={{
							position: 'absolute',
							left: 20,
							top: 20,
							width: 120.25,
							height: 60.25,
							backdropFilter: 'invert(1)',
						}}
					/>
				</div>
			</AbsoluteFill>
		);
	}

	if (frame === 4) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: 19.5,
						translate: '0.5px',
						top: 20,
						width: 140,
						height: 80,
						backdropFilter: 'brightness(0.5)',
					}}
				/>
				<div
					style={{
						position: 'absolute',
						left: 20.25,
						top: 105,
						width: 0.5,
						height: 20,
						boxSizing: 'border-box',
						padding: '0 0.25px',
						backgroundClip: 'content-box',
						backgroundColor: 'red',
						backdropFilter: 'brightness(1)',
					}}
				/>
			</AbsoluteFill>
		);
	}

	return (
		<AbsoluteFill style={{backgroundColor: '#122848'}}>
			<div
				style={{
					position: 'absolute',
					left: 80,
					width: 30,
					height: '100%',
					backgroundColor: 'white',
				}}
			/>
			<div
				style={{
					position: 'absolute',
					left: 20 + offset,
					top: 20 + offset,
					width: 146,
					height: 86,
					backgroundColor: '#ffffff55',
					color: 'white',
					font: 'bold 24px/86px Arial',
					textAlign: 'center',
					borderRadius: frame === 3 ? 0 : 16,
					backdropFilter: 'blur(8px)',
					border: '2px solid white',
				}}
			>
				{frame === 3 ? null : 'Title card'}
			</div>
		</AbsoluteFill>
	);
};

export const movingBackdrop = {
	id: 'moving-backdrop',
	width: 200,
	height: 140,
	fps: 30,
	durationInFrames: 7,
	component: MovingBackdrop,
};

const RotatedGlass = () => {
	const frame = useCurrentFrame();
	const degrees = [90, -90, 180, 90, 7, 30, 30, 30, 30][frame];
	return (
		<AbsoluteFill style={{background: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					left: 135,
					width: 25,
					top: 0,
					height: 180,
					background: 'white',
				}}
			/>
			<div
				style={{
					position: 'absolute',
					top: 62,
					height: 32,
					width: 320,
					background: '#f45',
				}}
			/>
			<div
				style={{
					position: 'absolute',
					left: frame === 7 ? 160 : 90,
					top: frame === 7 ? 90 : 54,
					width: 140,
					height: 72,
					backdropFilter:
						frame === 6
							? 'brightness(1)'
							: frame === 8
								? 'none'
								: frame === 3
									? 'invert(1)'
									: 'blur(8px)',
					background: frame === 1 ? '#fff4' : 'transparent',
					transform:
						frame === 7
							? 'translate(-50%, -50%) rotate(30deg)'
							: 'rotate(' + degrees + 'deg)',
				}}
			/>
		</AbsoluteFill>
	);
};

export const rotatedGlass = {
	id: 'rotated-glass',
	width: 320,
	height: 180,
	fps: 30,
	durationInFrames: 9,
	component: RotatedGlass,
} as const;

const ProjectedBackdrop = () => {
	const frame = useCurrentFrame();
	if (frame === 2) {
		return (
			<AbsoluteFill style={{backgroundColor: 'black'}}>
				<div
					style={{
						position: 'absolute',
						left: -20,
						top: 12,
						width: 112,
						height: 72,
						transform: 'translateZ(1px)',
						borderRadius: 12,
						backdropFilter: 'invert(1)',
					}}
				/>
			</AbsoluteFill>
		);
	}

	return (
		<AbsoluteFill style={{backgroundColor: 'black'}}>
			{[4, 52, 65, 86, 98, 152].map((left, index) => {
				const stripe = index % 2 === 1;
				return (
					<div
						key={left}
						style={{
							position: 'absolute',
							left,
							top: 40,
							width: stripe ? 2 : 10,
							height: 16,
							backgroundColor: stripe && frame === 1 ? 'white' : '#530020',
						}}
					/>
				);
			})}
			<div
				style={{
					position: 'absolute',
					left: 24,
					top: 12,
					width: 112,
					height: 72,
					transform:
						frame === 0
							? 'perspective(500px) rotateY(15deg)'
							: 'perspective(500px) rotateX(-25deg)',
					// Contrast preserves the white stripes unless the blur spreads their light first.
					backdropFilter: frame === 0 ? 'contrast(3)' : 'blur(4px) contrast(3)',
				}}
			/>
		</AbsoluteFill>
	);
};

export const projectedBackdrop = {
	id: 'projected-backdrop',
	width: 160,
	height: 96,
	fps: 30,
	durationInFrames: 3,
	component: ProjectedBackdrop,
};

const ScaledBackdrop = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: '#c64329'}}>
			<div
				style={{
					position: 'absolute',
					left: 162,
					top: 0,
					width: 36,
					height: 200,
					backgroundColor: '#318adc',
				}}
			/>
			<div
				style={{
					position: 'absolute',
					left: 100,
					top: 60,
					width: 160,
					height: 80,
					transform: 'scale(' + [0.5, 1.25, 1.5, 2][frame] + ')',
					borderRadius: frame % 2 === 1 ? 0 : 16,
					backgroundColor: frame % 2 === 1 ? 'transparent' : '#ffffff40',
					backdropFilter: ['blur(8px)', 'invert(1)', 'invert(1)', 'blur(8px)'][
						frame
					],
				}}
			/>
			{frame < 2 ? (
				<>
					<div
						style={{
							position: 'absolute',
							left: 18,
							top: 0,
							width: 16,
							height: 200,
							backgroundColor: '#318adc',
						}}
					/>
					<div
						style={{
							position: 'absolute',
							left: 0,
							top: -8,
							width: 48,
							height: 192,
							transform: frame === 1 ? 'scale(1.5)' : undefined,
							backdropFilter: frame === 1 ? 'invert(1)' : 'blur(4px)',
						}}
					/>
				</>
			) : null}
		</AbsoluteFill>
	);
};

export const scaledBackdrop = {
	id: 'scaled-backdrop',
	width: 360,
	height: 200,
	durationInFrames: 4,
	fps: 30,
	component: ScaledBackdrop,
};

const BlendedBackdrop = () => {
	const frame = useCurrentFrame();
	const rounded = frame === 2;
	const adjusted = frame === 1;
	return (
		<AbsoluteFill
			style={{
				background: rounded
					? 'repeating-linear-gradient(90deg,black 0 20px,white 20px 40px)'
					: 'linear-gradient(90deg, black 50%, white 50%)',
			}}
		>
			{(['screen', 'multiply', 'difference', 'overlay'] as const).map(
				(mixBlendMode, i) => (
					<div
						key={mixBlendMode}
						style={{
							borderRadius: rounded ? 12 : 0,
							position: 'absolute',
							left: adjusted ? (i === 0 ? 36.5 : -4) : 36,
							top: 12 + i * 40,
							width: 248,
							height: 36,
							...(adjusted && i >= 2
								? {zoom: 2, left: 18, top: 6 + i * 20, width: 124, height: 18}
								: {}),
							backgroundColor: rounded
								? 'transparent'
								: i % 2
									? '#136ac555'
									: '#136ac5',
							backdropFilter: 'blur(12px)',
							mixBlendMode,
						}}
					>
						{frame === 0 ? (
							<div
								style={{
									position: 'absolute',
									left: -16,
									top: 8,
									width: 32,
									height: 20,
									backgroundColor: '#ffcc00',
								}}
							/>
						) : null}
						{rounded ? (
							<div
								style={{
									position: 'absolute',
									inset: '0 16px',
									backgroundColor: i % 2 ? '#136ac555' : '#136ac5',
								}}
							/>
						) : null}
					</div>
				),
			)}
			<div
				style={{
					position: 'absolute',
					left: 0,
					top: 0,
					width: 320,
					height: 12,
					backgroundColor: 'red',
					backdropFilter: 'blur(4px)',
					mixBlendMode: 'screen',
					maskImage: 'linear-gradient(transparent, transparent)',
				}}
			/>
		</AbsoluteFill>
	);
};

export const blendedBackdrop = {
	id: 'blended-backdrop',
	width: 320,
	height: 180,
	durationInFrames: 3,
	fps: 30,
	component: BlendedBackdrop,
};
