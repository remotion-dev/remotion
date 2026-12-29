import React from 'react';
import {AbsoluteFill, Img, useCurrentFrame} from 'remotion';
import {makeImage} from './image-downscale';

const Component: React.FC = () => {
	const frame = useCurrentFrame();
	if (frame >= 5 && frame <= 14) {
		const fractional = frame % 2 === 1;
		const fit =
			frame >= 13
				? 'fill'
				: frame <= 6 || (frame >= 9 && frame <= 10)
					? 'contain'
					: 'cover';
		const style: React.CSSProperties = {
			position: 'absolute',
			// Cover extends 21.6px beyond each side. Keep both fitted edges
			// within the same pixel rounding interval as the integer control.
			left: fractional ? (fit === 'cover' ? 23.9375 : 23.625) : 24,
			top: fractional ? 39.375 : 39,
			width: 152,
			height: 122,
			borderRadius: 24,
			overflow: 'hidden',
			objectFit: fit,
		};
		return (
			<AbsoluteFill style={{backgroundColor: '#152344'}}>
				{frame >= 9 ? (
					<Img src={makeImage()} style={style} />
				) : (
					<canvas
						ref={(node) => {
							if (!node) return;
							const ctx = node.getContext('2d')!;
							ctx.fillStyle = '#559999';
							ctx.fillRect(0, 0, 512, 320);
							ctx.fillStyle = 'white';
							ctx.fillRect(100, 60, 300, 180);
						}}
						width={512}
						height={320}
						style={style}
					/>
				)}
			</AbsoluteFill>
		);
	}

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
