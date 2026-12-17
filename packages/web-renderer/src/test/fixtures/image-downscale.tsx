import {useMemo} from 'react';
import {AbsoluteFill, Img, useCurrentFrame} from 'remotion';

export const makeImage = () => {
	const canvas = document.createElement('canvas');
	canvas.width = 512;
	canvas.height = 320;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Missing 2D context');
	ctx.fillStyle = '#153457';
	ctx.fillRect(0, 0, 512, 320);
	ctx.fillStyle = '#ffb92e';
	for (let x = 0; x < 512; x += 5) ctx.fillRect(x, 0, 2, 320);
	ctx.fillStyle = '#25bfcf';
	for (let y = 0; y < 320; y += 7) ctx.fillRect(0, y, 512, 2);
	return canvas.toDataURL();
};

const ImageDownscale = () => {
	const frame = useCurrentFrame();
	const src = useMemo(makeImage, []);
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<Img
				src={src}
				style={{
					position: 'absolute',
					left: 16,
					top: 16,
					width: frame === 0 ? 128 : frame === 5 ? 137 : 160,
					height: frame === 0 || frame === 4 ? 80 : frame === 5 ? 117 : 120,
					objectFit: frame >= 3 ? 'cover' : frame === 2 ? 'contain' : 'fill',
					objectPosition:
						frame === 6
							? '20.339% 50%'
							: frame === 4
								? '0% 0%'
								: frame === 5
									? '100% 100%'
									: '50% 50%',
				}}
			/>
		</AbsoluteFill>
	);
};

export const imageDownscale = {
	id: 'image-downscale',
	component: ImageDownscale,
	width: 192,
	height: 152,
	fps: 30,
	durationInFrames: 7,
} as const;
