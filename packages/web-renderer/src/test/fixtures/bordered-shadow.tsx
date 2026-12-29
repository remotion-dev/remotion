import React from 'react';
import {useCurrentFrame} from 'remotion';
const scales = [
	1.09, 1.18, 1.27, 1.25, 0.75, 0.875, 0.9, 1.125, 1.05, 1.12, 1.22, 1.3,
];
const getShadow = (frame: number) => {
	if (frame >= 28 && frame < 32) return '4px 8px 0 8px #0009';
	if (frame >= 24) return '4px 8px 20px 8px #0009';
	if (frame < 4 || frame >= 12) return '0 8px 15px #0006';
	if (frame < 8) return 'inset 4px 8px #0006';
	return '0 5px 10px #0006,inset 2px 3px 6px #fff5';
};

const BorderedShadow: React.FC = () => {
	const frame = useCurrentFrame();
	const step = frame % 4;
	if (frame >= 40)
		return (
			<div style={{position: 'absolute', inset: 0, background: 'white'}}>
				<div
					style={{
						position: 'absolute',
						inset: 0,
						translate: '0.625px -0.625px',
					}}
				>
					<div style={{position: 'absolute', inset: 0, opacity: 0.5}}>
						<div
							style={{
								position: 'absolute',
								left: 88,
								top: 62,
								width: 88,
								height: 56,
								background: 'red',
								translate: frame === 41 ? '0.375px -0.375px' : undefined,
								transform: 'scale(2)',
								boxShadow: '4px 8px 0 2px blue',
							}}
						/>
					</div>
				</div>
			</div>
		);
	if (frame >= 38) {
		const clip = frame === 38;
		return (
			<div style={{position: 'absolute', inset: 0, background: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: clip ? 130.625 : 130.5,
						top: 60.5,
						width: 48,
						height: 32,
						background: 'red',
						border: '2px solid blue',
						overflow: clip ? 'hidden' : 'visible',
						translate: clip ? undefined : '-0.1px 0',
						transform: 'scale(2)',
						boxShadow: '4px 8px 0 2px black',
					}}
				>
					{clip ? (
						<div
							style={{
								position: 'absolute',
								inset: -10,
								background: 'lime',
							}}
						/>
					) : null}
				</div>
			</div>
		);
	}

	if (frame >= 36) {
		return (
			<div style={{position: 'absolute', inset: 0, background: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: 88,
						top: 62,
						width: 88,
						height: 56,
						background: 'red',
						translate: frame === 36 ? '0.625px -0.5px' : '-0.625px 0.5px',
						transform: 'scale(2)',
						boxShadow: '4px 8px 0 2px blue',
					}}
				/>
			</div>
		);
	}

	const factor =
		frame >= 32
			? scales[step]
			: frame >= 12 && frame < 24
				? scales[frame - 12]
				: 1;
	return (
		<div
			style={{
				position: 'absolute',
				inset: 0,
				background: '#152344',
				color: 'white',
				fontFamily: 'Arial',
			}}
		>
			<div
				style={{
					position: 'absolute',
					left: 30 + (14.375 * step) / 3,
					top: 48,
					width: 180,
					height: 84,
					background: '#136ac5',
					borderRadius: 22,
					font: 'bold 20px/84px Arial',
					textAlign: 'center',
					transform: factor === 1 ? undefined : 'scale(' + factor + ')',
					boxShadow: getShadow(frame),
					border: frame >= 24 ? 'none' : '2px solid #a8cdff',
				}}
			>
				<strong style={{fontSize: 32}}>$29</strong> / month
			</div>
		</div>
	);
};

export const borderedShadow = {
	id: 'BorderedShadow',
	component: BorderedShadow,
	width: 264,
	height: 180,
	fps: 30,
	durationInFrames: 42,
} as const;
