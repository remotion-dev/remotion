import {useMemo} from 'react';
import {AbsoluteFill, Img, useCurrentFrame} from 'remotion';
import {makeImage} from './image-downscale';

const RotatingPhoto = () => {
	const frame = useCurrentFrame();
	const src = useMemo(makeImage, []);
	const angle = [-15, -9, -3, 3, 9, 15, 30, 90][frame % 8];
	return (
		<AbsoluteFill style={{backgroundColor: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					left: 36,
					top: 30,
					width: 192,
					height: 120,
					transform: 'rotate(' + angle + 'deg)',
					...(frame < 8
						? {
								maskImage:
									'linear-gradient(90deg, transparent,black 32%,black 68%,transparent)',
							}
						: {clipPath: 'inset(6px round 16px)'}),
				}}
			>
				<Img src={src} style={{width: '100%', height: '100%'}} />
			</div>
		</AbsoluteFill>
	);
};

export const rotatingPhoto = {
	id: 'RotatingPhoto',
	width: 264,
	height: 180,
	component: RotatingPhoto,
	durationInFrames: 16,
	fps: 30,
} as const;
