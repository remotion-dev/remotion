import type {CSSProperties} from 'react';
import React from 'react';
import {AbsoluteFill} from 'remotion';

const cell = 180;

const box = (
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

const preserve3d: CSSProperties = {
	position: 'absolute',
	inset: 0,
	transformStyle: 'preserve-3d',
};

const flat: CSSProperties = {position: 'absolute', inset: 0};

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

const axisAlignedScenes: Record<string, React.ReactNode> = {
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
	'coplanar planes keep DOM order': (
		<div style={preserve3d}>
			<div style={box('red', {transform: 'translateZ(5px)'})} />
			<div style={box('blue', {transform: 'translateZ(5px)'}, true)} />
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
};

const grid = (scenes: Record<string, React.ReactNode>, columns: number) => {
	const entries = Object.entries(scenes);
	return {
		component: () => (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				{entries.map(([name, scene], index) => (
					<div
						key={name}
						style={{
							position: 'absolute',
							left: (index % columns) * cell,
							top: Math.floor(index / columns) * cell,
							width: cell,
							height: cell,
						}}
					>
						{scene}
					</div>
				))}
			</AbsoluteFill>
		),
		width: columns * cell,
		height: Math.ceil(entries.length / columns) * cell,
		fps: 30,
		durationInFrames: 1,
	};
};

export const preserve3dAxisAligned = {
	...grid(axisAlignedScenes, 4),
	id: 'preserve-3d-axis-aligned',
} as const;

export const preserve3dRotated = {
	...grid(rotatedScenes, 4),
	id: 'preserve-3d-rotated',
} as const;
