import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {spaceRaster32} from './background-image-url-space';
import {rasterMask} from './mask-image-url-sizing';

const Component = () => {
	const frame = useCurrentFrame();
	const source =
		frame % 2 === 0
			? 'image-set(url("' +
				rasterMask +
				'") 2x, url("' +
				spaceRaster32 +
				'") 1x)'
			: 'image-set(url("' + spaceRaster32 + '") 2x type("image/png"))';
	return (
		<AbsoluteFill
			style={{
				backgroundColor: '#ffbb40',
				backgroundImage:
					frame < 2
						? source
						: 'linear-gradient(90deg, #ac50ff 25%, transparent 25%), ' + source,
				backgroundSize:
					(frame < 2 ? '' : 'auto, ') +
					(frame % 2 === 0 ? '80px 80px' : 'auto'),
				imageRendering: 'pixelated',
			}}
		/>
	);
};

export const backgroundImageSet = {
	id: 'background-image-set',
	component: Component,
	width: 320,
	height: 160,
	fps: 30,
	durationInFrames: 4,
} as const;
