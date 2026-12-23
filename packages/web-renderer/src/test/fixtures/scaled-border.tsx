import {useMemo} from 'react';
import {AbsoluteFill, Img, useCurrentFrame} from 'remotion';

const source = () => {
	const canvas = document.createElement('canvas');
	canvas.width = 304;
	canvas.height = 272;
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = '#863ce8';
	ctx.fillRect(0, 0, 304, 272);
	ctx.fillStyle = 'teal';
	ctx.fillRect(160, 0, 144, 272);
	return canvas.toDataURL();
};

const Panel = () => {
	const frame = useCurrentFrame();
	const phase = frame >= 3 ? 0 : frame;
	const image = useMemo(source, []);
	return (
		<AbsoluteFill style={{backgroundColor: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					left: 54.375 + phase * 1.25,
					top: 40.625,
					width: 160,
					height: 144,
					boxSizing: 'border-box',
					border: '4px solid white',
					overflow: 'hidden',
					transform: 'scale(' + [1.25, 1.5, 0.75][phase] + ')',
				}}
			>
				{frame === 4 ? (
					<Img
						src={image}
						style={{
							position: 'absolute',
							left: 0,
							top: 0,
							width: 152,
							height: 136,
						}}
					/>
				) : frame === 3 || frame === 5 ? (
					<div
						style={{
							position: 'absolute',
							left: 0,
							top: 0,
							width: frame === 5 ? 152 : 152.5,
							height: frame === 5 ? 136 : 136.5,
							transform: frame === 5 ? 'scaleX(-1)' : undefined,
							backgroundImage:
								'linear-gradient(90deg, #863ce8 80px, teal 80px)',
						}}
					/>
				) : (
					<AbsoluteFill style={{backgroundColor: '#863ce8'}} />
				)}
			</div>
		</AbsoluteFill>
	);
};

export const scaledBorder = {
	id: 'scaled-border',
	width: 320,
	height: 240,
	fps: 30,
	durationInFrames: 6,
	component: Panel,
} as const;
