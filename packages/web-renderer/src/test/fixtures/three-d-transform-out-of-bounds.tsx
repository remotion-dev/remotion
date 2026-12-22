import {AbsoluteFill} from 'remotion';

export const RotatedCards = ({textured}: {readonly textured: boolean}) => {
	const backgroundImage = textured ? 'linear-gradient(red, red)' : 'none';
	return (
		<AbsoluteFill
			style={{
				backgroundColor: 'white',
				justifyContent: 'center',
				alignItems: 'center',
			}}
		>
			<div
				style={{
					position: 'absolute',
					left: -40,
					top: -9999,
					width: 100,
					height: 100,
					backgroundColor: 'red',
					backgroundImage,
					transform: 'rotateY(45deg) rotateX(30deg)',
				}}
			/>
			<div
				style={{
					position: 'absolute',
					width: 100,
					height: 100,
					backgroundColor: 'red',
					backgroundImage,
					transform: 'scaleX(-1) rotateY(10deg) rotateX(20deg)',
				}}
			/>
			<div
				style={{
					position: 'absolute',
					width: 100,
					height: 100,
					backgroundColor: 'red',
					backgroundImage,
					transform: 'rotateY(90deg)',
				}}
			/>
		</AbsoluteFill>
	);
};

export const threeDTransformOutOfBounds = {
	component: () => <RotatedCards textured={false} />,
	id: 'three-d-transform-out-of-bounds',
	width: 200,
	height: 200,
	fps: 30,
	durationInFrames: 100,
} as const;
