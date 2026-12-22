import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Component: React.FC = () => {
	return (
		<AbsoluteFill
			style={{
				justifyContent: 'center',
				alignItems: 'center',
				gap: 20,
				flexDirection: 'column',
			}}
		>
			<div
				style={{
					width: 100,
					height: 100,
					backgroundColor: 'lightblue',
					outline: '5px solid blue',
				}}
			/>
			<div
				style={{
					width: 100,
					height: 100,
					backgroundColor: 'lightgreen',
					outline: '3px dashed green',
					borderRadius: 10,
				}}
			/>
			<div
				style={{
					width: 100,
					height: 100,
					transform: 'rotateX(30deg) rotateY(30deg)',
					backgroundColor: 'lightyellow',
					outline: '2px dotted orange',
					outlineOffset: 5,
					overflow: 'hidden',
				}}
			/>
		</AbsoluteFill>
	);
};

export const outline = {
	component: Component,
	id: 'outline',
	width: 200,
	height: 450,
	fps: 25,
	durationInFrames: 1,
} as const;

const OutlineCases = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					left: 24.625,
					top: 18,
					width: 112,
					height: 60,
					backgroundColor: frame === 2 ? 'transparent' : '#136ac5',
					borderRadius: frame === 3 ? 0 : 16,
					outline: [
						'4px dashed white',
						'4px solid orange',
						'3px dotted white',
						'4px dashed white',
					][frame],
					outlineOffset: [6, 2, -5, 4][frame],
				}}
			/>
		</AbsoluteFill>
	);
};

export const outlineCases = {
	component: OutlineCases,
	id: 'outline-cases',
	width: 160,
	height: 96,
	fps: 30,
	durationInFrames: 4,
};
