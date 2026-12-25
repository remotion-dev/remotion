import React from 'react';
import {useCurrentFrame} from 'remotion';
const BorderedShadow: React.FC = () => {
	const frame = useCurrentFrame();
	const step = frame % 4;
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
					boxShadow:
						frame < 4
							? '0 8px 15px #0006'
							: frame < 8
								? 'inset 4px 8px #0006'
								: '0 5px 10px #0006,inset 2px 3px 6px #fff5',
					border: '2px solid #a8cdff',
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
	durationInFrames: 12,
} as const;
