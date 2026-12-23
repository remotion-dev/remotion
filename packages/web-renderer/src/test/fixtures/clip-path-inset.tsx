import React from 'react';
import {AbsoluteFill, Img} from 'remotion';

const Component: React.FC = () => {
	return (
		<AbsoluteFill
			style={{
				justifyContent: 'center',
				alignItems: 'center',
			}}
		>
			<div
				style={{
					width: 150,
					height: 150,
					backgroundColor: 'purple',
					clipPath: 'inset(20px 30px 40px 10px)',
				}}
			/>
		</AbsoluteFill>
	);
};

export const clipPathInset = {
	component: Component,
	id: 'clip-path-inset',
	width: 200,
	height: 200,
	fps: 30,
	durationInFrames: 1,
} as const;

const makeLabel = () => {
	const canvas = document.createElement('canvas');
	canvas.width = 256;
	canvas.height = 128;
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = '#f43';
	ctx.fillRect(48, 32, 128, 64);
	ctx.fillStyle = '#9ff';
	ctx.fillRect(64, 32, 32, 64);
	return canvas.toDataURL();
};

const ScaledInset: React.FC<{readonly background: boolean | null}> = ({
	background,
}) => {
	const src = React.useMemo(makeLabel, []);
	return (
		<AbsoluteFill style={{backgroundColor: '#152344', color: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: 64.375,
					top: 44.75,
					width: 256,
					height: 128,
					transform: 'scale(1.25)',
					clipPath: 'inset(0 32px 0 0 round 16px)',
					font: 'bold 24px Arial',
					textAlign: background ? 'center' : undefined,
					lineHeight: background ? '128px' : undefined,
					backgroundImage: background ? `url(${src})` : undefined,
				}}
			>
				{background ? (
					'Intro'
				) : (
					<>
						<Img
							src={src}
							style={{position: 'absolute', inset: 0, width: 256, height: 128}}
						/>
						<div
							style={{
								position: 'absolute',
								left: 70,
								top: 42,
								font: 'bold 24px Arial',
							}}
						>
							Intro
						</div>
					</>
				)}
			</div>
		</AbsoluteFill>
	);
};

export const scaledInsetLabel = {
	id: 'scaled-inset-label',
	width: 384,
	height: 216,
	fps: 30,
	durationInFrames: 1,
	component: () => <ScaledInset background={null} />,
} as const;

export const scaledInsetBackground = {
	...scaledInsetLabel,
	id: 'scaled-inset-background',
	component: () => <ScaledInset background />,
} as const;
