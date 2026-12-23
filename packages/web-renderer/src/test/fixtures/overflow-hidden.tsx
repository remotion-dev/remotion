import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Component: React.FC = () => {
	const frame = useCurrentFrame();
	if (frame >= 1 && frame <= 4) {
		const fractional = frame % 2 === 1;
		return (
			<AbsoluteFill style={{backgroundColor: '#152344'}}>
				<div
					style={{
						position: 'absolute',
						left: fractional ? 23.625 : 24,
						top: fractional ? 39.375 : 39,
						width: 152,
						height: 122,
						borderRadius: 24,
						boxSizing: 'border-box',
						border: frame >= 3 ? '2px dashed white' : undefined,
						overflow: 'hidden',
					}}
				>
					<AbsoluteFill
						style={{
							backgroundColor: '#559999',
							...(frame >= 3
								? {left: -10, top: -10, width: 180, height: 150}
								: {}),
						}}
					/>
				</div>
			</AbsoluteFill>
		);
	}

	return (
		<AbsoluteFill
			style={{
				justifyContent: 'center',
				alignItems: 'center',
			}}
		>
			<div
				style={{
					width: 100,
					height: 100,
					backgroundColor: 'blue',
					display: 'flex',
					justifyContent: 'center',
					alignItems: 'center',
					overflow: 'hidden',
				}}
			>
				<div
					style={{
						width: 100,
						height: 100,
						backgroundColor: 'orange',
						transform: 'rotate(45deg)',
					}}
				/>
			</div>
		</AbsoluteFill>
	);
};

export const overflowHidden = {
	component: Component,
	id: 'overflow-hidden',
	width: 200,
	height: 200,
	fps: 30,
	durationInFrames: 100,
} as const;
