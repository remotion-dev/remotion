import {useCurrentFrame} from 'remotion';

const ZoomedBackdrop = () => {
	const first = useCurrentFrame() === 0;
	return (
		<>
			{Array.from({length: 22}, (_, n) => (
				<div
					key={n}
					style={{
						position: 'absolute',
						top: 0,
						bottom: 0,
						left: n * 5,
						width: 5,
						background: n % 2 ? 'yellow' : 'red',
					}}
				/>
			))}
			<div
				style={{
					position: 'absolute',
					left: 31,
					top: 24,
					width: 48,
					height: 32,
					overflow: 'hidden',
					backdropFilter: first ? 'blur(3px)' : 'invert(1)',
					transform: first
						? 'perspective(570px) scale(1.5)'
						: 'perspective(570px) scale(2)',
				}}
			/>
			{first ? null : (
				// A half-pixel translation must leave the stripes above the card sharp.
				<div
					style={{
						position: 'absolute',
						left: 31.5,
						top: 3,
						width: 48,
						height: 2,
						overflow: 'hidden',
						backdropFilter: 'brightness(1)',
						transform: 'perspective(570px) scale(2)',
					}}
				/>
			)}
		</>
	);
};

export const zoomedBackdrop = {
	id: 'ZoomedBackdrop',
	width: 110,
	height: 80,
	fps: 30,
	durationInFrames: 2,
	component: ZoomedBackdrop,
};
