import {useMemo} from 'react';
import {AbsoluteFill, Img, useCurrentFrame} from 'remotion';
import {makeImage} from './image-downscale';

const Cover = () => {
	const frame = useCurrentFrame();
	const source = useMemo(makeImage, []);
	return (
		<AbsoluteFill style={{backgroundColor: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					left: 100.5,
					top: 80.5,
					width: 120,
					height: 80,
					opacity: 0.75,
					transform: frame === 8 ? 'rotate(90deg)' : 'scale(0.5)',
				}}
			>
				<Img
					src={source}
					style={{
						display: 'block',
						width: '100%',
						height: '100%',
						objectFit: 'cover',
						objectPosition: 'right bottom',
					}}
				/>
			</div>
		</AbsoluteFill>
	);
};

const Caption = () => {
	const frame = useCurrentFrame();
	if (frame >= 8) return <Cover />;
	return (
		<AbsoluteFill style={{backgroundColor: 'black'}}>
			<div
				style={{
					position: 'absolute',
					left: 72,
					top: 68,
					width: 160,
					height: 96,
					color: 'white',
					font: 'bold 32px/40px Arial',
					opacity: [0.25, 0.5, 0.75, 1][frame % 4],
					transform: frame < 4 ? 'rotate(13deg)' : 'rotate(90deg) scale(1.25)',
				}}
			>
				<div>Export</div>
			</div>
		</AbsoluteFill>
	);
};

export const rotatedCaption = {
	id: 'rotated-caption',
	width: 240,
	height: 208,
	fps: 30,
	durationInFrames: 10,
	component: Caption,
} as const;
