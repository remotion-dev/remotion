import {useCurrentFrame} from 'remotion';

const ZoomedBackdrop = () => {
	const frame = useCurrentFrame();
	const left = 31 + Math.max(0, frame - 2) / 4;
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
					left,
					top: 24,
					width: 48,
					height: 32,
					overflow: 'hidden',
					backdropFilter: frame === 0 ? 'blur(3px)' : 'invert(1)',
					transform:
						frame === 0
							? 'perspective(570px) scale(1.5)'
							: 'perspective(570px) scale(2)',
				}}
			/>
			{frame === 0 ? null : (
				<div
					style={{
						position: 'absolute',
						left: frame === 1 ? 31.5 : left,
						top: 3,
						width: 48,
						height: 2,
						overflow: 'hidden',
						backdropFilter: frame === 1 ? 'brightness(1)' : 'blur(0.1px)',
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
	durationInFrames: 7,
	component: ZoomedBackdrop,
};
