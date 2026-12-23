import {useCurrentFrame} from 'remotion';

const SlidingBackdrop = () => {
	const frame = useCurrentFrame();
	const invert = frame === 1 || frame === 3;
	const horizontal = frame >= 10;
	const turn = frame === 8 || frame === 9;
	const transform = horizontal
		? 'none'
		: turn
			? 'rotate(90deg)'
			: frame % 4 < 2
				? 'translateX(0.75px)'
				: invert
					? 'none'
					: 'translateX(1px)';
	return (
		<div
			style={{
				position: 'absolute',
				inset: 0,
				background: frame >= 8 ? 'transparent' : 'red',
			}}
		>
			<div
				style={{
					position: 'absolute',
					inset: horizontal ? '38px 0' : '0 38px',
					background: 'blue',
				}}
			/>
			<div
				style={{
					position: 'absolute',
					left: 12,
					top: 26,
					width: 88,
					height: 60,
					transform,
				}}
			>
				<div
					style={{
						position: 'absolute',
						inset: 0,
						...(frame >= 4
							? {
									borderRadius: 10,
									backgroundColor: 'rgba(0, 0, 0, 0.25)',
									boxShadow: frame % 2 === 1 ? '0 2px 4px #0008' : 'none',
								}
							: {}),
						backdropFilter: invert ? 'invert(1)' : 'blur(4px)',
					}}
				/>
			</div>
		</div>
	);
};

export const slidingBackdrop = {
	id: 'SlidingBackdrop',
	width: 112,
	height: 112,
	durationInFrames: 12,
	fps: 30,
	component: SlidingBackdrop,
};
