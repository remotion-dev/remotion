import {useCurrentFrame} from 'remotion';

const SlidingBackdrop = () => {
	const frame = useCurrentFrame();
	return (
		<div style={{position: 'absolute', inset: 0, background: 'red'}}>
			<div
				style={{position: 'absolute', inset: '0 38px', background: 'blue'}}
			/>
			<div
				style={{
					position: 'absolute',
					left: 12,
					top: 10,
					width: 88,
					height: 60,
					transform:
						frame < 2
							? 'translateX(0.75px)'
							: frame === 2
								? 'translateX(1px)'
								: 'none',
				}}
			>
				<div
					style={{
						position: 'absolute',
						inset: 0,
						backdropFilter: frame % 2 === 0 ? 'blur(4px)' : 'invert(1)',
					}}
				/>
			</div>
		</div>
	);
};

export const slidingBackdrop = {
	id: 'SlidingBackdrop',
	width: 112,
	height: 80,
	durationInFrames: 4,
	fps: 30,
	component: SlidingBackdrop,
};
