import type {CSSProperties} from 'react';
import {AbsoluteFill, Img, useCurrentFrame} from 'remotion';

const box = (
	color: string,
	zIndex: number | 'auto',
	second = false,
): CSSProperties => ({
	position: 'absolute',
	left: second ? 50 : 20,
	top: second ? 50 : 20,
	width: 100,
	height: 100,
	backgroundColor: color,
	zIndex,
});

const StackingContextSiblings: React.FC = () => {
	const frame = useCurrentFrame();
	const scenes = [
		{
			id: 'positive',
			content: (
				<>
					<div style={box('red', frame === 0 ? 2 : 0)} />
					<div style={box('blue', 1, true)} />
				</>
			),
		},
		{
			id: 'negative',
			content: (
				<>
					<div style={box('red', -1)} />
					<div style={box('blue', -2, true)} />
				</>
			),
		},
		{
			id: 'equal',
			content: (
				<>
					<div style={box('red', 1)} />
					<div style={box('blue', 1, true)} />
				</>
			),
		},
		{
			id: 'nested',
			content: (
				<>
					<div style={box('red', 2)}>
						<div
							style={{
								...box('yellow', -100),
								left: 10,
								top: 10,
								width: 70,
								height: 70,
							}}
						/>
					</div>
					<div style={box('blue', 1, true)} />
				</>
			),
		},
		{
			id: 'flex-level',
			content: (
				<div
					style={{
						display: 'flex',
						position: 'absolute',
						inset: 20,
						isolation: 'isolate',
					}}
				>
					<div
						style={{
							width: 90,
							height: 90,
							flexShrink: 0,
							background: 'red',
							zIndex: 2,
						}}
					/>
					<div
						style={{
							width: 90,
							height: 90,
							flexShrink: 0,
							marginLeft: -40,
							background: 'blue',
							zIndex: 1,
						}}
					/>
				</div>
			),
		},
		{
			id: 'grid-level',
			content: (
				<div
					style={{
						display: 'grid',
						position: 'absolute',
						inset: 20,
						isolation: 'isolate',
					}}
				>
					<div style={{gridArea: '1 / 1', background: 'red', zIndex: 2}} />
					<div
						style={{
							gridArea: '1 / 1',
							margin: 20,
							background: 'blue',
							zIndex: 1,
						}}
					/>
				</div>
			),
		},
		{
			id: 'ignored-static-level',
			content: (
				<>
					<div
						style={{
							...box('red', 10),
							position: 'static',
							width: 100,
							height: 100,
							transform: 'translate(20px,20px)',
						}}
					/>
					<div style={box('blue', 1, true)} />
				</>
			),
		},
		{
			id: 'transform-auto',
			content: (
				<>
					<div style={{...box('red', 'auto'), transform: 'translate(0px)'}} />
					<div style={box('blue', -1, true)} />
				</>
			),
		},
		{
			id: 'escaping-control',
			content: (
				<>
					<div style={box('blue', 1, true)} />
					<div>
						<div style={box('red', 10)} />
					</div>
				</>
			),
		},
		{
			id: 'clipped',
			content: (
				<div
					style={{
						position: 'absolute',
						left: 20,
						top: 20,
						width: 100,
						height: 100,
						overflow: 'hidden',
						isolation: 'isolate',
					}}
				>
					<div style={{...box('red', 2), left: 0, top: 0}} />
					<div style={{...box('blue', 1, true), left: 40, top: 40}} />
				</div>
			),
		},
		{
			id: 'flex-order',
			content: (
				<div
					style={{
						display: 'flex',
						position: 'absolute',
						inset: 20,
						isolation: 'isolate',
					}}
				>
					<div
						style={{
							width: 90,
							height: 90,
							flexShrink: 0,
							background: 'red',
							zIndex: 1,
							order: 2,
							marginLeft: -40,
						}}
					/>
					<div
						style={{
							width: 90,
							height: 90,
							flexShrink: 0,
							background: 'blue',
							zIndex: 1,
							order: 1,
						}}
					/>
				</div>
			),
		},
		{
			id: 'grid-order',
			content: (
				<div
					style={{
						display: 'grid',
						position: 'absolute',
						inset: 20,
						isolation: 'isolate',
					}}
				>
					<div
						style={{gridArea: '1 / 1', background: 'red', zIndex: 1, order: 2}}
					/>
					<div
						style={{
							gridArea: '1 / 1',
							margin: 20,
							background: 'blue',
							zIndex: 1,
							order: 1,
						}}
					/>
				</div>
			),
		},
		{
			id: 'display-contents-control',
			content: (
				<>
					<div style={box('blue', 1, true)} />
					<div
						style={{
							display: 'contents',
							position: 'relative',
							zIndex: 2,
							isolation: 'isolate',
						}}
					>
						<div style={{display: 'contents'}}>
							<div style={box('red', 0)} />
						</div>
					</div>
				</>
			),
		},
	];
	return (
		<AbsoluteFill>
			{scenes.map((scene, i) => (
				<div
					key={scene.id}
					style={{
						position: 'absolute',
						left: (i % 5) * 180,
						top: Math.floor(i / 5) * 180,
						width: 180,
						height: 180,
						isolation: 'isolate',
						background: 'white',
					}}
				>
					{scene.content}
				</div>
			))}
		</AbsoluteFill>
	);
};

export const stackingContextSiblings = {
	component: StackingContextSiblings,
	id: 'stacking-context-siblings',
	width: 900,
	height: 540,
	fps: 30,
	durationInFrames: 2,
} as const;

const MixedLayers = () => {
	const frame = useCurrentFrame();
	const layer: CSSProperties = {
		width: 110,
		height: 110,
		backgroundColor: '#176bdd',
	};
	const caption: CSSProperties = {
		position: 'absolute',
		left: 24,
		top: 38,
		width: 102,
		height: 45,
		backgroundColor: '#fec540',
	};
	const image =
		'data:image/svg+xml,' +
		encodeURIComponent(
			'<svg xmlns="http://www.w3.org/2000/svg" width="110" height="110"><path fill="#176bdd" d="M0 0h110v110H0z"/><circle cx="55" cy="55" r="42" fill="#83dbef"/></svg>',
		);
	const scenes = {
		staticParent: (
			<div style={{display: ['block', 'flex', 'grid', 'inline-flex'][frame]}}>
				<div
					style={{
						...caption,
						font: 'bold 18px/45px Arial',
						textAlign: 'center',
						willChange: frame === 3 ? 'opacity' : 'auto',
					}}
				>
					{frame === 1 ? (
						<span>
							<strong>Title</strong>
						</span>
					) : (
						'Title'
					)}
				</div>
				{frame === 2 ? (
					<div>
						<Img style={layer} src={image} />
					</div>
				) : (
					<Img style={layer} src={image} />
				)}
			</div>
		),
		hinted: (
			<>
				<div
					style={{
						...layer,
						willChange: ['z-index', 'position', 'contain', 'z-index, opacity'][
							frame
						],
					}}
				/>
				<div style={{...caption, position: 'static', marginTop: -80}} />
			</>
		),
		animated: (
			<>
				<div style={{...layer, transform: 'translateX(0)'}} />
				<div
					ref={(node) => {
						if (!node) return;
						const animation = node.animate(
							frame === 3
								? [
										{transform: 'translateX(4px)'},
										{transform: 'none', offset: 0.4},
										{transform: 'none'},
									]
								: frame === 2
									? [
											{filter: 'blur(4px)'},
											{filter: 'none', offset: 0.4},
											{filter: 'none'},
										]
									: [{opacity: 0}, {opacity: 1, offset: 0.4}, {opacity: 1}],
							{duration: 1000, fill: 'forwards'},
						);
						animation.pause();
						animation.currentTime = frame ? 500 : 2000;
					}}
					style={{...caption, position: 'static', marginTop: -80}}
				/>
			</>
		),
		fade: (
			<>
				<div style={{...layer, transform: 'translateX(0)'}} />
				<div
					style={{
						...caption,
						position: 'static',
						marginTop: -80,
						animation: [
							'caption-fade 1s -2s paused forwards',
							'caption-fade 1s -.5s paused forwards',
							'caption-out 1s 1s paused backwards',
							'caption-out 1s 1s paused none',
						][frame],
					}}
				/>
			</>
		),
		transitionName: (
			<>
				<div style={{...layer, transform: 'translateX(0)'}} />
				<div
					style={{
						...caption,
						position: 'static',
						marginTop: -80,
						viewTransitionName: 'caption-card',
					}}
				/>
			</>
		),
		motionPath: (
			<>
				<div style={{...layer, transform: 'translateX(0)'}} />
				<div
					style={{
						width: 90,
						height: 50,
						marginTop: -60,
						backgroundColor: 'orange',
						offsetPath: 'path("M45 75 H55")',
						offsetRotate: '0deg',
						offsetDistance: frame ? '100%' : '0%',
					}}
				/>
			</>
		),
		svgContainment: (
			<>
				<div style={{...caption, zIndex: 1}} />
				<svg style={{contain: 'paint'}} width={110} height={110}>
					<rect width={110} height={110} fill="blue" />
				</svg>
			</>
		),
		absoluteOrder: (
			<>
				<div
					style={{...layer, position: 'absolute', left: 0, top: 0, order: 1}}
				/>
				<div style={{...caption, order: 0}} />
			</>
		),
		preserved: (
			<div style={{font: 'bold 18px/30px Arial'}}>
				<span style={{transformStyle: 'preserve-3d'}}>
					Inline <span>text</span>
				</span>
			</div>
		),
		contained: (
			<>
				<div style={{...layer, transform: 'translateX(0)'}} />
				<div
					style={{
						width: 90,
						height: 50,
						marginTop: -60,
						backgroundColor: 'orange',
						contentVisibility: 'auto',
					}}
				/>
			</>
		),
		caption: (
			<>
				<div
					style={{
						...caption,
						zIndex: frame ? 2 : 'auto',
						font: 'bold 18px/45px Arial',
						textAlign: 'center',
					}}
				>
					Caption
				</div>
				<Img style={layer} src={image} />
			</>
		),
		negative: (
			<>
				<div style={layer} />
				<div style={{...caption, zIndex: -1}} />
			</>
		),
		positive: (
			<>
				<div style={{...caption, zIndex: 1}} />
				<div style={{...layer, position: 'absolute'}} />
			</>
		),
		inline: (
			<>
				<span
					style={{
						background: 'red',
						padding: '0 30px',
						...(frame
							? {contentVisibility: 'auto'}
							: {transform: 'translateX(0)'}),
					}}
				>
					{'\u2003'}
				</span>
				<span style={{background: 'blue', padding: '0 30px', marginLeft: -45}}>
					{'\u2003'}
				</span>
			</>
		),
		fallback: (
			<>
				<div style={{gridArea: '1 / 1'}}>
					<span />
				</div>
				<div style={{display: 'contents'}}>
					<div style={{...layer, zIndex: -1, gridArea: '1 / 1'}} />
					<div style={{...caption, position: 'static', gridArea: '1 / 1'}} />
				</div>
			</>
		),
		flattened: (
			<>
				<div
					style={{...layer, gridArea: '1 / 1', transform: 'translateX(0)'}}
				/>
				<div style={{display: 'contents'}}>
					<div
						style={{
							...caption,
							position: 'static',
							gridArea: '1 / 1',
							zIndex: 0,
						}}
					/>
				</div>
			</>
		),
		grid: (
			<>
				<div style={{...layer, order: 2, gridArea: '1 / 1'}} />
				<div
					style={{...caption, position: 'static', gridArea: '1 / 1', order: 1}}
				/>
			</>
		),
	};
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>
				{
					'@keyframes caption-out { from {opacity:1} to {opacity:0} } @keyframes caption-fade { from {opacity:0} 40%,to {opacity:1} }'
				}
			</style>
			{Object.entries(scenes).map(([id, children], i) => (
				<div
					key={id}
					style={{
						position: 'absolute',
						isolation: 'isolate',
						top: 2 + 114 * Math.floor(i / 6),
						left: 2 + 132 * (i % 6),
						width: 130,
						height: 110,
						display:
							id === 'absoluteOrder'
								? frame
									? 'flex'
									: 'grid'
								: id === 'fallback' || id === 'grid' || id === 'flattened'
									? 'grid'
									: 'block',
					}}
				>
					{id === 'caption' && !frame ? (
						<div style={{position: 'relative'}}>{children}</div>
					) : (
						children
					)}
				</div>
			))}
		</AbsoluteFill>
	);
};

export const mixedLayers = {
	component: MixedLayers,
	id: 'mixed-layers',
	width: 792,
	height: 342,
	fps: 30,
	durationInFrames: 4,
} as const;

const tileSize = {width: 60, height: 60};

const PositiveLayers: React.FC = () => {
	const frame = useCurrentFrame();
	if (frame === 20) {
		return (
			<AbsoluteFill style={{isolation: 'isolate', backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: 10,
						top: 16,
						font: 'bold 24px/40px Arial',
						textDecoration: 'underline',
					}}
				>
					<span style={{backgroundColor: 'rgba(255,170,0,0.5)'}}>Playing</span>
				</div>
				<div style={{position: 'absolute', top: 80}}>
					<div
						style={{
							position: 'absolute',
							zIndex: 2,
							width: 120,
							height: 30,
							backgroundColor: '#176bdd',
						}}
					/>
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 24) {
		const overlay = (
			<div style={{...box('#dd4957', frame === 24 ? -1 : 1), ...tileSize}} />
		);
		const layer = (
			<div style={{display: 'contents'}}>
				<div style={{display: 'contents'}}>{overlay}</div>
			</div>
		);
		const gradient = (
			<div
				style={{
					...box('blue', 'auto', true),
					...tileSize,
					background: 'linear-gradient(blue, blue)',
				}}
			>
				<span />
			</div>
		);
		return (
			<AbsoluteFill style={{isolation: 'isolate', backgroundColor: 'white'}}>
				{frame === 24 ? gradient : layer}
				{frame === 24 ? layer : gradient}
			</AbsoluteFill>
		);
	}

	if (frame >= 21) {
		return (
			<AbsoluteFill style={{isolation: 'isolate', backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: 14,
						top: 8,
						width: 64,
						height: 86,
						backgroundColor: '#dd4957',
						zIndex: 1,
					}}
				/>
				<div
					style={{
						position: 'absolute',
						width: 156,
						height: 116,
						background: 'linear-gradient(blue, blue)',
						display: frame === 21 ? 'block' : frame === 22 ? 'flex' : 'grid',
					}}
				>
					<div
						style={{
							zIndex: 1,
							display: frame === 21 ? 'block' : 'contents',
							width: 90,
							height: 100,
							backgroundColor: 'orange',
						}}
					/>
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 16) {
		const stripe = (
			<div
				style={{
					position: 'absolute',
					left: 14,
					top: 8,
					width: 64,
					height: 86,
					backgroundColor: '#dd4957',
					zIndex: 1,
				}}
			/>
		);
		const badge = (
			<div
				style={{
					position: 'absolute',
					left: 36,
					top: 15,
					width: 78,
					height: 24,
					backgroundColor: 'orange',
					zIndex: frame === 18 ? -1 : 2,
				}}
			/>
		);
		const title =
			frame === 16 ? (
				<>Hello{badge}</>
			) : (
				<div
					style={{
						position: 'absolute',
						width: 156,
						height: 116,
						backgroundColor: '#176bdd',
						color: 'white',
					}}
				>
					Caption{badge} Two
				</div>
			);
		return (
			<AbsoluteFill
				style={{
					display: 'block',
					backgroundColor: 'white',
					font: 'bold 24px/44px Arial',
				}}
			>
				{frame === 19 ? title : stripe}
				{frame === 19 ? stripe : title}
			</AbsoluteFill>
		);
	}

	if (frame >= 10) {
		const overlay = (
			<div
				style={{
					position: 'absolute',
					left: 40,
					top: 20,
					width: 100,
					height: 70,
					backgroundColor: '#dd4957',
					zIndex: 1,
				}}
			/>
		);
		const wrapper = (
			<div
				style={{
					position: 'absolute',
					left: 20,
					top: 10,
					width: 80,
					height: 70,
					backgroundColor: '#176bdd',
					opacity: frame === 14 ? 0.5 : 1,
					overflow: frame === 15 ? 'hidden' : 'visible',
					isolation: frame === 15 ? 'isolate' : 'auto',
				}}
			>
				<div
					style={{
						position: 'absolute',
						left: 15,
						top: 30,
						width: 90,
						height: 30,
						backgroundColor: 'orange',
						zIndex: frame === 12 || frame === 13 ? -1 : 2,
					}}
				/>
			</div>
		);
		return (
			<AbsoluteFill
				style={{
					backgroundColor: 'white',
					isolation: frame === 13 ? 'isolate' : 'auto',
				}}
			>
				{frame === 11 ? wrapper : overlay}
				{frame === 11 ? overlay : wrapper}
			</AbsoluteFill>
		);
	}

	const front = frame === 2 ? 2 : frame === 4 ? 0 : 1;
	const back = (['auto', 0, 1, 1, 1] as const)[frame] ?? 'auto';
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: 20,
					top: 15,
					width: 90,
					height: 60,
					backgroundColor: '#dd4957',
					zIndex: front,
				}}
			/>
			<div
				style={{
					position: frame === 8 ? 'static' : 'absolute',
					marginLeft: frame === 8 ? 60 : 0,
					marginTop: frame === 8 ? 30 : 0,
					left: 60,
					top: 30,
					width: 90,
					height: 60,
					backgroundColor: '#176bdd',
					zIndex: back,
					isolation: frame === 5 ? 'isolate' : 'auto',
				}}
			>
				{frame >= 5 ? (
					<div
						style={{
							position: 'absolute',
							width: 50,
							height: 40,
							backgroundColor: 'orange',
							opacity: frame === 6 ? 0.5 : 1,
							zIndex: frame === 5 || frame === 9 ? 3 : frame === 7 ? 0 : 'auto',
						}}
					/>
				) : null}
			</div>
		</AbsoluteFill>
	);
};

export const positiveLayers = {
	component: PositiveLayers,
	id: 'positive-layers',
	width: 160,
	height: 120,
	fps: 30,
	durationInFrames: 26,
} as const;

const NestedOrder = () => {
	const frame = useCurrentFrame();
	const layout = frame % 3;
	const item = frame >= 3;
	const display = layout === 0 ? 'block' : layout === 1 ? 'flex' : 'grid';
	const tile = (first: boolean) => (
		<div
			style={{
				...box(
					first ? '#ff6347' : '#2a5bd7',
					frame >= 9 ? 'auto' : item ? 2 : first ? 2 : 1,
					!first,
				),
				...tileSize,
				position: frame >= 6 ? 'static' : item ? 'relative' : 'absolute',
				order: first ? 1 : 0,
				...(item
					? {
							flexShrink: 0,
							gridArea: '1 / 1',
							marginTop: layout === 0 && !first ? -tileSize.height : 0,
							marginRight: layout === 1 ? -tileSize.width : 0,
						}
					: {}),
			}}
		/>
	);
	return (
		<AbsoluteFill
			style={{display: 'block', background: 'white', isolation: 'isolate'}}
		>
			<div style={{display}}>
				{tile(true)}
				{item ? tile(false) : null}
			</div>
			{item ? (
				<div style={{...box('gold', 1), ...tileSize, left: 45, top: 40}} />
			) : (
				tile(false)
			)}
		</AbsoluteFill>
	);
};

export const nestedOrder = {
	component: NestedOrder,
	id: 'nested-order',
	width: 160,
	height: 120,
	fps: 30,
	durationInFrames: 12,
} as const;

const clipModes = [
	'hidden',
	'clip',
	'hidden',
	'hidden',
	'auto',
	'hidden scroll',
	'clip visible',
	'visible clip',
] as const;

const ClippedLayer = () => {
	const frame = useCurrentFrame();
	const behind = frame === 2;
	const panel = (
		<div
			style={{
				position: 'absolute',
				left: 45,
				top: 15,
				width: 96,
				height: 65,
				backgroundColor: '#ef476f',
				zIndex: behind ? 0 : 1,
			}}
		/>
	);
	return (
		<AbsoluteFill style={{isolation: 'isolate', backgroundColor: '#152344'}}>
			{behind ? panel : null}
			<div
				style={{
					position: 'relative',
					width: 114,
					height: 63,
					overflow: clipModes[frame],
					scrollbarWidth: 'none',
				}}
			>
				<div
					style={{
						position: 'absolute',
						left: 16,
						top: 33,
						width: 123,
						height: 40,
						zIndex: behind ? -1 : 2,
						backgroundColor: frame === 3 ? 'transparent' : '#ffcc48',
					}}
				>
					<div
						style={{
							position: 'absolute',
							left: 32,
							top: 10,
							width: 64,
							height: 8,
							backgroundColor: '#152344',
						}}
					/>
				</div>
			</div>
			{behind ? null : panel}
		</AbsoluteFill>
	);
};

export const clippedLayer = {
	component: ClippedLayer,
	id: 'clipped-layer',
	width: 144,
	height: 81,
	fps: 30,
	durationInFrames: clipModes.length,
} as const;

type LayerCase = {
	readonly name: string;
	readonly icon: 'marker' | 'inside' | 'panel' | 'sibling' | null;
	readonly markerStyle: CSSProperties;
	readonly clipped: boolean | null;
	readonly nested: boolean | null;
	readonly panelStyle: CSSProperties | null;
};

const raisedPanel = {position: 'relative', zIndex: 1} as const;
const defaults = {clipped: null, nested: null, icon: null, panelStyle: null};
const layerCases: LayerCase[] = [
	{...defaults, name: 'absolute', markerStyle: {position: 'absolute'}},
	{
		...defaults,
		name: 'nested-zero',
		markerStyle: {position: 'relative', zIndex: 0},
		nested: true,
	},
	{
		...defaults,
		name: 'transformed',
		markerStyle: {transform: 'translateX(0px)'},
	},
	{
		...defaults,
		name: 'positioned-panel',
		markerStyle: {position: 'relative'},
		panelStyle: {position: 'relative'},
	},
	{
		...defaults,
		name: 'clipped-relative',
		clipped: true,
		markerStyle: {position: 'relative'},
	},
	{
		...defaults,
		name: 'clipped-above',
		clipped: true,
		markerStyle: {position: 'relative', zIndex: 2},
		panelStyle: raisedPanel,
	},
	{
		...defaults,
		name: 'clipped-transform',
		clipped: true,
		markerStyle: {transform: 'translateX(0px)'},
	},
	{
		...defaults,
		name: 'clipped-behind',
		clipped: true,
		markerStyle: {position: 'relative'},
		panelStyle: raisedPanel,
	},
	{
		...defaults,
		name: 'svg-marker',
		markerStyle: {position: 'relative', zIndex: 2},
		icon: 'marker',
		panelStyle: raisedPanel,
	},
	{
		...defaults,
		name: 'svg-inside',
		markerStyle: {position: 'relative'},
		icon: 'inside',
	},
	{
		...defaults,
		name: 'svg-panel',
		markerStyle: {position: 'relative'},
		icon: 'panel',
	},
	{
		...defaults,
		name: 'svg-sibling',
		markerStyle: {position: 'relative'},
		icon: 'sibling',
	},
];

const AutoLayer = ({
	markerStyle,
	clipped,
	nested,
	panelStyle,
	icon,
}: LayerCase) => {
	const graphic = (
		<svg
			width={12}
			height={16}
			style={{display: 'block', ...(icon === 'marker' ? markerStyle : {})}}
		>
			<rect width={12} height={16} fill="#18c" />
		</svg>
	);
	const marker =
		icon === 'marker' ? (
			graphic
		) : (
			<div style={{width: 22, height: 20, background: '#fc3', ...markerStyle}}>
				{icon === 'inside' ? graphic : null}
			</div>
		);
	return (
		<AbsoluteFill style={{isolation: 'isolate', display: 'block'}}>
			<div
				style={{
					height: 24,
					width: clipped ? 16 : 24,
					background: clipped ? 'transparent' : '#246',
					overflow: clipped ? 'hidden' : 'visible',
				}}
			>
				{nested ? <div>{marker}</div> : marker}
			</div>
			<div
				style={{
					background: '#a23',
					height: 16,
					marginTop: -16,
					...panelStyle,
				}}
			>
				{icon === 'panel' ? graphic : null}
			</div>
			{icon === 'sibling' ? graphic : null}
		</AbsoluteFill>
	);
};

const OrderedCaptions = () => (
	<>
		{['grid', 'flex'].map((display, row) =>
			[2, 0, 2, 2].map((order, column) => {
				const nested = column >= 2;
				const zIndex = column === 3 ? 2 : 0;
				const item = {
					width: 36,
					height: 40,
					...(display === 'grid'
						? {gridArea: '1 / 1'}
						: {flexShrink: 0, marginRight: -36}),
				};
				return (
					<div
						key={`${display}-${order}-${nested}-${zIndex}`}
						style={{
							position: 'absolute',
							left: column * 36,
							top: row * 40,
							width: 36,
							height: 40,
							display,
							isolation: 'isolate',
						}}
					>
						<div
							style={{
								...item,
								display: nested ? display : 'block',
								order,
								background: 'navy',
							}}
						>
							<div
								style={{
									position: 'absolute',
									inset: 10,
									zIndex,
									background: 'red',
								}}
							/>
						</div>
						<div
							style={{
								...item,
								position: 'relative',
								order: 1,
								background: 'green',
							}}
						>
							<div
								style={{
									position: 'absolute',
									inset: 5,
									zIndex,
									background: 'blue',
								}}
							/>
						</div>
					</div>
				);
			}),
		)}
	</>
);

const AutoLayers = () => {
	if (useCurrentFrame() === 1) return <OrderedCaptions />;
	return (
		<>
			{layerCases.map((item, frame) => (
				<div
					key={item.name}
					style={{
						position: 'absolute',
						left: (frame % 6) * 24,
						top: Math.floor(frame / 6) * 40,
						width: 24,
						height: 40,
						isolation: 'isolate',
					}}
				>
					<AutoLayer {...item} />
				</div>
			))}
		</>
	);
};

export const autoLayers = {
	component: AutoLayers,
	id: 'auto-layers',
	width: 144,
	height: 81,
	fps: 30,
	durationInFrames: 2,
} as const;
