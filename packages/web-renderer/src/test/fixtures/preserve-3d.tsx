import type {CSSProperties} from 'react';
import React from 'react';
import {AbsoluteFill} from 'remotion';

const cell = 180;

export const box = (
	color: string,
	extra: CSSProperties,
	second = false,
): CSSProperties => ({
	position: 'absolute',
	left: second ? 50 : 20,
	top: second ? 50 : 20,
	width: 100,
	height: 100,
	backgroundColor: color,
	...extra,
});

export const preserve3d: CSSProperties = {
	position: 'absolute',
	inset: 0,
	transformStyle: 'preserve-3d',
};

const flat: CSSProperties = {position: 'absolute', inset: 0};

const translucentPlanes = (
	<>
		<div style={box('rgba(0, 0, 255, 0.5)', {})} />
		<div style={box('rgba(0, 128, 0, 0.5)', {}, true)} />
	</>
);

const cube = (faces: [string, string][]) =>
	faces.map(([color, transform]) => (
		<div
			key={color}
			style={{
				position: 'absolute',
				left: 40,
				top: 40,
				width: 100,
				height: 100,
				backgroundColor: color,
				transform,
			}}
		/>
	));

const cubeFaces: [string, string][] = [
	['red', 'translateZ(50px)'],
	['orange', 'rotateY(90deg) translateZ(50px)'],
	['green', 'rotateX(90deg) translateZ(50px)'],
	['blue', 'rotateY(180deg) translateZ(50px)'],
	['purple', 'rotateY(-90deg) translateZ(50px)'],
	['black', 'rotateX(-90deg) translateZ(50px)'],
];

export const horizontalSplit = (depth: number) => (
	<div style={preserve3d}>
		<div
			style={box('blue', {
				transform: 'matrix3d(1,0,0,0,0,1,1,0,0,0,1,0,0,0,0,1)',
			})}
		/>
		<div style={box('green', {transform: `translateZ(${depth}px)`})} />
	</div>
);

const stripedPlane = (transform: string, left = 26, top = 42) => (
	<div
		style={{
			position: 'absolute',
			left,
			top,
			width: 128,
			height: 96,
			backgroundColor: 'navy',
			transform,
		}}
	>
		{Array.from({length: 8}, (_, i) => (
			<div
				key={i}
				style={{
					position: 'absolute',
					left: i * 16,
					top: 8,
					width: 8,
					height: 80,
					backgroundColor: 'cyan',
				}}
			/>
		))}
	</div>
);

const diagonalSplit = (slope: number) => (
	<div style={preserve3d}>
		<div
			style={box('red', {
				transform: `matrix3d(1,0,${slope},0,0,1,1,0,0,0,1,0,0,0,0,1)`,
			})}
		/>
		<div style={box('blue', {})} />
	</div>
);

const axisAlignedScenes: Record<string, React.ReactNode> = {
	// Paint this flat overlap first. Between composited planes Chromium
	// can round its green channel differently when the slots overlap.
	'a boxless wrapper cannot establish a 3D context': (
		<div style={{display: 'contents', transformStyle: 'preserve-3d'}}>
			{translucentPlanes}
		</div>
	),
	'compressed planes stay visible along either axis': (
		<div style={preserve3d}>
			<div
				style={box('red', {
					width: 16384,
					height: 32,
					top: 80,
					transformOrigin: '0 0',
					transform: 'scale3d(0.0078125, 1, 0)',
				})}
			/>
			<div
				style={box('navy', {
					width: 16384,
					height: 32,
					transformOrigin: '0 0',
					transform: 'translateZ(1px) scaleX(0.0078125)',
				})}
			/>
			<div
				style={box('cyan', {
					width: 16,
					height: 16384,
					left: 152,
					transformOrigin: '0 0',
					transform: 'translateZ(1px) scaleY(0.0078125)',
				})}
			/>
		</div>
	),
	'nearer plane first in DOM': (
		<div style={preserve3d}>
			<div style={box('red', {transform: 'translateZ(20px)'})} />
			<div style={box('blue', {transform: 'translateZ(0px)'}, true)} />
		</div>
	),
	'untransformed plane in front of a plane pushed back': (
		<div style={preserve3d}>
			<div style={box('red', {})} />
			<div style={box('blue', {transform: 'translateZ(-10px)'}, true)} />
		</div>
	),
	'planes beyond the coplanar tolerance sort by depth': (
		<div style={preserve3d}>
			<div style={box('red', {transform: 'translateZ(0.051px)'})} />
			<div style={box('blue', {transform: 'translateZ(0px)'}, true)} />
		</div>
	),
	'nearly coplanar planes keep DOM order': (
		<div style={preserve3d}>
			<div style={box('red', {transform: 'translateZ(0.05px)'})} />
			<div style={box('blue', {transform: 'translateZ(0px)'}, true)} />
		</div>
	),
	'coplanar planes keep DOM order': (
		<div style={preserve3d}>
			<div style={box('red', {transform: 'translateZ(5px)'})} />
			<div style={box('blue', {transform: 'translateZ(5px)'}, true)} />
		</div>
	),
	'translucent planes blend as separate layers': (
		<div style={preserve3d}>{translucentPlanes}</div>
	),
	'a boxless wrapper passes through the 3D context': (
		<div style={preserve3d}>
			<div style={{display: 'contents'}}>{translucentPlanes}</div>
		</div>
	),
	'parent seen from behind': (
		<div style={{...preserve3d, transform: 'rotateY(180deg)'}}>
			<div style={box('red', {transform: 'translateZ(20px)'})} />
			<div style={box('blue', {}, true)} />
		</div>
	),
	'translate property': (
		<div style={preserve3d}>
			<div style={box('red', {translate: '0 0 20px'})} />
			<div style={box('blue', {translate: '0 0 1px'}, true)} />
		</div>
	),
	'vertical split on a pixel boundary': (
		<div style={preserve3d}>
			<div
				style={box('blue', {
					transform: 'matrix3d(1,0,-1,0,0,1,0,0,0,0,1,0,0,0,0,1)',
				})}
			/>
			<div style={box('green', {})} />
		</div>
	),
	'diagonal split through pixel centers': diagonalSplit(1),
	'diagonal split through opposite corners': diagonalSplit(-1),
	'steep diagonal split': diagonalSplit(2),
	'shallow diagonal split': diagonalSplit(-0.5),
	'translucent plane crossing diagonally': (
		<div style={preserve3d}>
			<div style={box('blue', {})} />
			<div
				style={box('rgba(255, 0, 0, 0.5)', {
					transform: 'rotate3d(1, 1, 0, 0.002rad)',
				})}
			/>
		</div>
	),
	'horizontal split through pixel centers': horizontalSplit(0.5),
	'horizontal split just past pixel centers': horizontalSplit(0.501),
	'horizontal split beyond subpixel rounding': horizontalSplit(0.503),
	'overflow flattens the context': (
		<div style={{...preserve3d, overflow: 'hidden'}}>
			<div style={box('red', {transform: 'translateZ(20px)'})} />
			<div style={box('blue', {}, true)} />
		</div>
	),
	'card flip with hidden backfaces': (
		<div style={{...preserve3d, transform: 'rotateY(180deg)'}}>
			<div style={{...box('red', {backfaceVisibility: 'hidden'}), width: 60}} />
			<div
				style={{
					...box('blue', {
						backfaceVisibility: 'hidden',
						transform: 'rotateY(180deg)',
					}),
					width: 60,
				}}
			/>
			<div
				style={{
					...preserve3d,
					left: 90,
					width: 80,
					backfaceVisibility: 'hidden',
				}}
			>
				A
				<div style={box('red', {left: 0, width: 36})} />
				<div style={{display: 'contents'}}>
					<div
						style={box('green', {
							zIndex: 2,
							left: 40,
							width: 36,
							transform: 'rotateY(180deg)',
						})}
					/>
				</div>
				<div
					style={box('purple', {
						left: 40,
						top: 70,
						width: 36,
						height: 70,
						zIndex: 1,
						transform: 'rotateY(180deg)',
					})}
				/>
			</div>
		</div>
	),
	'nested preserve-3d': (
		<div style={preserve3d}>
			<div style={{...preserve3d, transform: 'translateZ(10px)'}}>
				<div style={box('red', {transform: 'translateZ(20px)'})} />
				<div style={box('blue', {}, true)} />
			</div>
		</div>
	),
	'opaque plane crossing a painted parent': (
		<div style={{...preserve3d, backgroundColor: 'white'}}>
			<div
				style={box('blue', {
					transform: 'matrix3d(1,0,0.02,0,0,1,0,0,0,0,1,0,0,0,0,1)',
				})}
			/>
		</div>
	),
	'opaque plane crossing an earlier sibling': (
		<div style={preserve3d}>
			<div style={box('red', {})} />
			<div
				style={box('blue', {
					transform: 'matrix3d(1,0,0,0,0,1,0.02,0,0,0,1,0,0,0,0,1)',
				})}
			/>
		</div>
	),
	'opaque plane before a sibling in paint order': (
		<div style={preserve3d}>
			<div style={box('red', {zIndex: 1})} />
			<div
				style={box('blue', {
					transform: 'matrix3d(1,0,0,0,0,1,0.02,0,0,0,1,0,0,0,0,1)',
				})}
			/>
		</div>
	),
	'opaque plane crossing a transparent parent': (
		<div style={preserve3d}>
			<div
				style={box('blue', {
					transform: 'matrix3d(1,0,0.02,0,0,1,0,0,0,0,1,0,0,0,0,1)',
				})}
			/>
		</div>
	),
	'opaque plane wholly above a painted parent': (
		<div style={{...preserve3d, backgroundColor: 'white'}}>
			<div
				style={box('blue', {
					transform: 'matrix3d(1,0,0.02,0,0,1,0,0,0,0,1,0,0,0,150,1)',
				})}
			/>
		</div>
	),
	'translucent plane with depth increasing across its width': (
		<div style={preserve3d}>
			<div
				style={box('rgba(0, 0, 255, 0.5)', {
					transform: 'matrix3d(1,0,1,0,0,1,0,0,0,0,1,0,0,0,150,1)',
				})}
			/>
		</div>
	),
	'partial edge on a wider translucent plane': (
		<div style={preserve3d}>
			<div
				style={box('rgba(0, 0, 255, 0.5)', {
					width: 128,
					height: 128,
					transform: 'matrix3d(1,0,0.3,0,0,1,0,0,0,0,1,0,0,0,150,1)',
				})}
			/>
		</div>
	),
	'translucent plane with depth decreasing across its height': (
		<div style={preserve3d}>
			<div
				style={box('rgba(0, 0, 255, 0.5)', {
					transform: 'matrix3d(1,0,0,0,0,1,-0.02,0,0,0,1,0,0,0,150,1)',
				})}
			/>
		</div>
	),
	'child shadow extends past the transformed plane': (
		<div
			style={{
				position: 'absolute',
				left: 8,
				top: 58,
				width: 64,
				height: 64,
				transform: 'translateZ(1px)',
			}}
		>
			<div
				style={{
					position: 'absolute',
					inset: 0,
					backgroundColor: 'navy',
					filter: 'drop-shadow(96px 0 0 red)',
				}}
			/>
		</div>
	),
	'child behind its parent': (
		<div style={preserve3d}>
			<div style={{...box('red', {}), transformStyle: 'preserve-3d'}}>
				<div style={box('blue', {transform: 'translateZ(-30px)'}, true)} />
			</div>
		</div>
	),
	'planes of nested contexts interleave': (
		<div style={preserve3d}>
			<div style={preserve3d}>
				<div style={box('red', {transform: 'translateZ(10px)'})} />
				<div
					style={{
						...box('orange', {transform: 'translateZ(50px)'}),
						left: 80,
						top: 5,
					}}
				/>
			</div>
			<div style={box('blue', {transform: 'translateZ(30px)'}, true)} />
		</div>
	),
};

const rotatedScenes: Record<string, React.ReactNode> = {
	cube: (
		<div style={{...preserve3d, transform: 'rotateX(-25deg) rotateY(35deg)'}}>
			{cube(cubeFaces)}
		</div>
	),
	'cube from the other side, reversed DOM order': (
		<div style={{...preserve3d, transform: 'rotateX(30deg) rotateY(-140deg)'}}>
			{cube([...cubeFaces].reverse())}
		</div>
	),
	'tilted parent, coplanar children with 2D transforms': (
		<div style={{...preserve3d, transform: 'rotateY(40deg)'}}>
			<div style={box('red', {transform: 'translateX(40px)'})} />
			<div style={box('blue', {}, true)} />
		</div>
	),
	'tilted parent, nearer plane first in DOM': (
		<div style={{...preserve3d, transform: 'rotateY(-40deg)'}}>
			<div style={box('red', {transform: 'translateZ(30px)'})} />
			<div style={box('blue', {}, true)} />
		</div>
	),
	'nested preserve-3d in a tilted parent': (
		<div style={{...preserve3d, transform: 'rotateX(50deg)'}}>
			<div style={{...preserve3d, transform: 'translateZ(10px)'}}>
				<div style={box('red', {transform: 'translateZ(20px)'})} />
				<div style={box('blue', {}, true)} />
			</div>
		</div>
	),
	'perspective on the 3D context': (
		<div style={{...preserve3d, perspective: 300}}>
			<div style={box('red', {transform: 'rotateY(50deg)'})} />
			<div style={box('blue', {transform: 'translateZ(-80px)'}, true)} />
		</div>
	),
	'perspective with origin, cube': (
		<div style={{...flat, perspective: 400, perspectiveOrigin: '20px 30px'}}>
			<div style={{...preserve3d, transform: 'rotateX(-25deg) rotateY(35deg)'}}>
				{cube(cubeFaces)}
			</div>
		</div>
	),
	'perspective does not reach through a flat element': (
		<div style={{...flat, perspective: 200}}>
			<div style={flat}>
				<div style={box('red', {transform: 'rotateY(50deg)'})} />
				<div style={box('blue', {transform: 'translateZ(60px)'}, true)} />
			</div>
		</div>
	),
	'perspective leaves untransformed content alone': (
		<div style={{...flat, perspective: 200}}>
			<div style={box('red', {})} />
			<div style={box('blue', {}, true)} />
		</div>
	),
	'nested 3D context under perspective': (
		<div style={{...flat, perspective: 300}}>
			<div style={{...preserve3d, transform: 'rotateY(30deg)'}}>
				<div style={{...preserve3d, transform: 'translateZ(20px)'}}>
					<div style={box('red', {transform: 'translateZ(40px)'})} />
					<div style={box('blue', {}, true)} />
				</div>
			</div>
		</div>
	),
	'translate property under perspective': (
		<div style={{...preserve3d, perspective: 300}}>
			<div style={box('red', {translate: '0 0 60px'})} />
			<div style={box('blue', {translate: '10px 0 -60px'}, true)} />
		</div>
	),
	'floor receding under perspective': (
		<div style={{...preserve3d, perspective: 200}}>
			<div style={box('blue', {transform: 'translateZ(-40px)'})} />
			<div style={box('red', {transform: 'rotateX(70deg)'}, true)} />
		</div>
	),
	'two planes crossing': (
		<div style={{...preserve3d, transform: 'rotateX(-20deg) rotateY(25deg)'}}>
			<div
				style={box('red', {left: 40, top: 40, transform: 'rotateY(60deg)'})}
			/>
			<div
				style={box('blue', {left: 40, top: 40, transform: 'rotateY(-60deg)'})}
			/>
		</div>
	),
	'three planes crossing': (
		<div style={{...preserve3d, transform: 'rotateX(-30deg) rotateY(30deg)'}}>
			<div style={box('red', {left: 40, top: 40})} />
			<div
				style={box('blue', {left: 40, top: 40, transform: 'rotateY(90deg)'})}
			/>
			<div
				style={box('green', {left: 40, top: 40, transform: 'rotateX(90deg)'})}
			/>
		</div>
	),
	'translucent planes crossing under perspective': (
		<div style={{...preserve3d, perspective: 300}}>
			<div
				style={box('rgba(255, 0, 0, 0.6)', {
					left: 40,
					top: 40,
					transform: 'rotateY(50deg)',
				})}
			/>
			<div
				style={box('rgba(0, 0, 255, 0.6)', {
					left: 40,
					top: 40,
					transform: 'rotateY(-50deg)',
				})}
			/>
		</div>
	),
	'child behind its tilted parent': (
		<div style={{...preserve3d, transform: 'rotateY(30deg)'}}>
			<div style={{...box('red', {}), transformStyle: 'preserve-3d'}}>
				<div style={box('blue', {transform: 'translateZ(-30px)'}, true)} />
			</div>
		</div>
	),
	'planes of nested contexts interleave in a tilted parent': (
		<div style={{...preserve3d, transform: 'rotateY(35deg)'}}>
			<div style={preserve3d}>
				<div style={box('red', {transform: 'translateZ(10px)'})} />
				<div
					style={{
						...box('orange', {transform: 'translateZ(50px)'}),
						left: 80,
						top: 5,
					}}
				/>
			</div>
			<div style={box('blue', {transform: 'translateZ(30px)'}, true)} />
		</div>
	),
	'opacity applies to a flattened group once': (
		<div style={{...flat, perspective: 300}}>
			<div style={{...flat, opacity: 0.5, transform: 'rotateY(30deg)'}}>
				<div style={box('red', {})} />
				<div style={box('blue', {}, true)} />
			</div>
		</div>
	),
	'back face decided by the viewing angle': (
		<div style={{...flat, perspective: 200, perspectiveOrigin: '300px 50%'}}>
			<div
				style={box('red', {
					width: 60,
					transform: 'rotateY(100deg)',
					backfaceVisibility: 'hidden',
				})}
			/>
			<div
				style={box(
					'blue',
					{
						width: 60,
						transform: 'rotateY(-80deg)',
						backfaceVisibility: 'hidden',
					},
					true,
				)}
			/>
		</div>
	),
	'plane magnified by perspective': (
		<div style={{...flat, perspective: 300}}>
			<div
				style={{
					position: 'absolute',
					left: 75,
					top: 75,
					width: 30,
					height: 30,
					transform: 'translateZ(200px)',
					border: '2px solid black',
					borderRadius: 8,
					backgroundImage: 'linear-gradient(90deg, red 50%, white 50%)',
				}}
			/>
		</div>
	),
	'drop shadow of an element outside the picture': (
		<div style={{...flat, perspective: 400}}>
			<div
				style={{
					position: 'absolute',
					left: -100,
					top: 60,
					width: 50,
					height: 50,
					backgroundColor: 'red',
					transformOrigin: '0 0',
					transform: 'translateX(-150px) scaleX(2) rotateY(-20deg)',
					filter: 'drop-shadow(150px 0 0 blue)',
				}}
			/>
		</div>
	),
};

export const grid = (
	scenes: Record<string, React.ReactNode>,
	columns: number,
	stride: number | null,
	trim: number | null,
) => {
	const spacing = stride ?? cell;
	const entries = Object.entries(scenes);
	return {
		component: () => (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				{entries.map(([name, scene], index) => (
					<div
						key={name}
						style={{
							position: 'absolute',
							left: (index % columns) * spacing - (trim ?? 0),
							top: Math.floor(index / columns) * spacing - (trim ?? 0),
							width: cell,
							height: cell,
						}}
					>
						{scene}
					</div>
				))}
			</AbsoluteFill>
		),
		width: columns * spacing,
		height: Math.ceil(entries.length / columns) * spacing,
		fps: 30,
		durationInFrames: 1,
	};
};

export const preserve3dAxisAligned = {
	// Keep each 180px containing block. The last row places the shadow
	// between shorter neighbors so its right edge stays clear.
	...grid(axisAlignedScenes, 5, 160, 10),
	id: 'preserve-3d-axis-aligned',
} as const;

const faceTransforms = [5, 30, 60].flatMap((angle) => [
	`rotateX(${angle}deg)`,
	`rotateY(${angle}deg)`,
	`rotate3d(1, 1, 0, ${angle}deg)`,
	`rotate3d(1, -2, 0, ${angle}deg)`,
]);

// The painted faces fit inside [8,128) on each axis. Pack only
// their blank margins, keeping the original 180px perspective boxes.
const crossingStride = 120;
const crossingInset = 8;

export const fadingCrossings = {
	...grid(
		Object.fromEntries([
			...[0.1, 0.25, 0.49, 0.5, 0.51, 0.7, 0.9, 1].flatMap((opacity) =>
				['X', 'Y'].map((axis) => {
					const transform = `rotate${axis}(${Math.atan(1 / 50)}rad)`;
					return [
						`${axis}-${opacity}`,
						<div key={axis} style={preserve3d}>
							<div style={box('red', {transform, opacity})} />
							<div style={box('blue', {transform: 'translateZ(0)'})} />
						</div>,
					];
				}),
			),
			...[0.1, 0.25, 0.49, 0.5, 0.51, 0.7, 0.9, 0.99999].map((opacity, i) => {
				const transform = i % 2 === 0 ? 'rotateY(30deg)' : 'rotateX(60deg)';
				return [
					'direct-' + opacity,
					<div key={opacity} style={{...flat, perspective: 500}}>
						<div
							style={box(i < 4 ? 'blue' : '#cf6325', {transform, opacity})}
						/>
					</div>,
				];
			}),
		]),
		4,
		crossingStride,
		crossingInset,
	),
	id: 'fading-crossings',
} as const;

const crossingGrid = (
	id: string,
	fadeFlat: boolean,
	perspective: number | null,
) =>
	({
		...grid(
			Object.fromEntries(
				['X', 'Y'].flatMap((axis) =>
					[0.1, 0.25, 0.49, 0.5, 0.51, 0.7, 0.9, 1].map((opacity) => {
						const name = axis + '-' + opacity;
						return [
							name,
							<div
								key={name}
								style={{...preserve3d, perspective: perspective ?? undefined}}
							>
								<div
									style={box('red', {
										transform: 'rotate' + axis + '(30deg)',
										opacity: fadeFlat ? (axis === 'X' ? 1 : 0.5) : opacity,
									})}
								/>
								<div
									style={box('blue', {
										transform: 'translateZ(0)',
										opacity: fadeFlat ? opacity : 1,
									})}
								/>
							</div>,
						];
					}),
				),
			),
			4,
			crossingStride,
			crossingInset,
		),
		id,
	}) as const;

// Two tilted faces meet close to pixel centers on a diagonal.
export const diagonalCrossings = {
	...grid(
		Object.fromEntries(
			['X', 'Y'].flatMap((axis) =>
				[0.5, 1].map((opacity) => {
					const name = axis + '-' + opacity;
					const other = axis === 'X' ? 'Y' : 'X';
					return [
						name,
						<div key={name} style={{...preserve3d, perspective: 1600}}>
							<div
								style={box('red', {
									transform: 'rotate' + axis + '(5deg)',
									opacity,
								})}
							/>
							<div
								style={box('blue', {
									transform: 'rotate' + other + '(5deg)',
									opacity: 0.5,
								})}
							/>
						</div>,
					];
				}),
			),
		),
		4,
		crossingStride,
		crossingInset,
	),
	id: 'diagonal-crossings',
} as const;

export const perspectiveCrossings = crossingGrid(
	'perspective-crossings',
	false,
	200,
);
export const flatFaceCrossings = crossingGrid('flat-face-crossings', true, 200);
export const flatOrthographicCrossings = crossingGrid(
	'flat-orthographic-crossings',
	true,
	null,
);

export const fractionalCrossings = {
	...grid(
		Object.fromEntries(
			[20.25, 20.5, 20.75, 21].flatMap((offset) =>
				['X', 'Y'].flatMap((axis) =>
					[false, true].map((reverse) => {
						const transform = `rotate${axis}(30deg)`;
						const tilted = box('red', {
							left: offset,
							top: offset,
							transform,
							opacity: 0.5,
						});
						const flatFace = box('blue', {transform: 'translateZ(0)'});
						const name = `${axis}-${offset}-${reverse}`;
						return [
							name,
							<div key={name} style={preserve3d}>
								<div style={reverse ? flatFace : tilted} />
								<div style={reverse ? tilted : flatFace} />
							</div>,
						];
					}),
				),
			),
		),
		4,
		crossingStride,
		crossingInset,
	),
	id: 'fractional-crossings',
} as const;

export const filteredFractionalCrossings = {
	...fractionalCrossings,
	id: 'filtered-fractional-crossings',
	component: () => (
		<AbsoluteFill style={{filter: 'brightness(0.8)'}}>
			<fractionalCrossings.component />
		</AbsoluteFill>
	),
} as const;

export const orthographicFaces = {
	...grid(
		Object.fromEntries(
			faceTransforms.map((transform) => [
				transform,
				<div key={transform} style={preserve3d}>
					<div style={box('red', {transform})} />
				</div>,
			]),
		),
		4,
		null,
		null,
	),
	// Moving the diagonal faces changes subpixel edge coverage.
	// Keep the original origins and crop only the right and bottom margins.
	width: 672,
	height: 496,
	id: 'orthographic-faces',
} as const;

export const preserve3dRotated = {
	...grid(rotatedScenes, 5, null, null),
	id: 'preserve-3d-rotated',
} as const;

const croppedZooms = [1.1, 1.2, 1.3, 1.6].flatMap((zoom) =>
	[true, false].map((perspective) => ({
		id:
			(perspective ? 'perspective-zoom-' : 'scale-zoom-') +
			Math.round(zoom * 100),
		width: 128,
		height: 96,
		durationInFrames: 1,
		fps: 30,
		component: () => (
			<div
				style={{
					...preserve3d,
					backgroundColor: 'white',
					perspective: perspective ? 500 : undefined,
				}}
			>
				{stripedPlane(
					perspective
						? `translateZ(${500 - 500 / zoom}px)`
						: `translateZ(1px) scale(${zoom})`,
					0,
					0,
				)}
			</div>
		),
	})),
);

// Adding these planes to the main grid changes how software Chromium
// composites other scenes in the native reference.
export const viewportZooms = [
	{
		...grid(
			{
				'fractional zoom keeps stripe edges sharp': (
					<div style={preserve3d}>
						{stripedPlane('translateZ(1px) scale(1.25)')}
					</div>
				),
				'perspective produces the same 1.25x zoom': (
					<div style={{...preserve3d, perspective: 500}}>
						{stripedPlane('translateZ(100px)')}
					</div>
				),
				'perspective keeps stripes sharp across a rounded CSS matrix': (
					<div style={{...preserve3d, perspective: 500}}>
						{stripedPlane('translateZ(55.5555555556px)')}
					</div>
				),
			},
			3,
			164,
			8,
		),
		id: 'preserve-3d-fractional-zoom',
	},
	...croppedZooms,
];

// The far crop is just above an integer in layer space. Exercise both
// sides of the snap threshold and the opposite edge of the viewport.
export const clippedWalls = [29.969, 29.968, 30].flatMap((depth) =>
	[false, true].map((vertical) => ({
		id: `projected-wall-${vertical ? 'vertical' : 'horizontal'}-${Math.round(depth * 1000)}`,
		width: vertical ? 540 : 640,
		height: vertical ? 640 : 540,
		fps: 30,
		durationInFrames: 1,
		component: () => (
			<AbsoluteFill style={{backgroundColor: '#101820', perspective: 400}}>
				<div
					style={{
						position: 'absolute',
						left: '50%',
						top: '50%',
						width: 0,
						height: 0,
						transformStyle: 'preserve-3d',
					}}
				>
					{(vertical
						? ['rotateX(-90deg)', 'rotateX(90deg)']
						: ['rotateY(90deg)', 'rotateY(-90deg)']
					).map((rotation, i) => (
						<div
							key={rotation}
							style={{
								position: 'absolute',
								left: vertical ? -90 : -200,
								top: -200,
								width: vertical ? 180 : 400,
								height: vertical ? 400 : 180,
								backgroundColor: vertical
									? ['#2244dd', '#dddd22'][i]
									: ['#dd2222', '#22dd44'][i],
								transform: `translateZ(${depth}px) ${rotation} translateZ(-200px)`,
							}}
						/>
					))}
				</div>
			</AbsoluteFill>
		),
	})),
);

export const parallelFloors = [
	{id: 'near-first'},
	{id: 'far-first', reverse: true},
	{id: 'shared-paint', ceiling: '#ff0033'},
	{id: 'shared-paint-reversed', ceiling: '#dddd22', reverse: true},
	{id: 'close-edges', farZ: -160},
	{id: 'overlap', ceiling: '#ff0033', farZ: -140},
].map(({id, reverse, ceiling = '#2244dd', farZ = -170}) => ({
	id: 'parallel-floors-' + id,
	width: 960,
	height: 540,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: '#101820', perspective: 400}}>
			<div
				style={{
					position: 'absolute',
					left: '50%',
					top: '50%',
					width: 0,
					height: 0,
					transformStyle: 'preserve-3d',
				}}
			>
				{['ceiling', ...(reverse ? ['far', 'near'] : ['near', 'far'])].map(
					(face) => (
						<div
							key={face}
							style={{
								position: 'absolute',
								left: -200,
								top: -200,
								width: 400,
								height: 180,
								backgroundColor:
									face === 'ceiling'
										? ceiling
										: face === 'far'
											? '#ff0033'
											: '#dddd22',
								transform: `translateZ(${face === 'far' ? farZ : 30}px) rotateX(${face === 'ceiling' ? -90 : 90}deg) translateZ(-200px)`,
							}}
						/>
					),
				)}
			</div>
		</AbsoluteFill>
	),
}));

// Shrink each opacity surface along with its grid slot. Overlapping
// transparent margins can change how software Chrome blends the groups.
// Shift both boxes by half the removed space to preserve the rotation origin.
export const flattenedOpacityGroups = {
	id: 'flattened-opacity-groups',
	...grid(
		Object.fromEntries(
			[0.25, 0.5, 0.7, 0.9].flatMap((opacity) =>
				[
					'translateZ(1px)',
					'rotateY(60deg)',
					'rotateX(-60deg)',
					'rotateY(180deg)',
				].map((transform) => [
					`${transform} at ${opacity}`,
					<div
						key={`${transform}-${opacity}`}
						style={{
							position: 'absolute',
							width: 144,
							height: 144,
							opacity,
							transform,
						}}
					>
						<div style={box('red', {left: 2, top: 2})} />
						<div style={box('blue', {left: 32, top: 32})} />
					</div>,
				]),
			),
		),
		4,
		144,
		null,
	),
};

const translucentFace = (
	color: string,
	perspective: number | null,
	opacity: number,
) => (
	<div
		style={{
			...preserve3d,
			width: 128,
			height: 128,
			perspective: perspective ?? undefined,
		}}
	>
		<div
			style={box(color, {
				left: 14,
				top: 14,
				transform: 'rotateY(50deg) translateZ(1px)',
				opacity,
			})}
		/>
	</div>
);
export const translucentFaces = {
	...grid(
		{
			orthographic: translucentFace('rgba(255, 0, 0, 0.25)', null, 1),
			perspective: translucentFace('rgba(0, 0, 255, 0.5)', 300, 1),
			dark: translucentFace('rgba(0, 0, 0, 0.8)', 300, 1),
			combined: translucentFace('rgba(255, 0, 0, 0.5)', 300, 0.5),
		},
		2,
		128,
		null,
	),
	id: 'translucent-faces',
} as const;
