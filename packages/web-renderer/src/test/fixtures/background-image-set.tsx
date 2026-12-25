import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {spaceRaster32} from './background-image-url-space';
import {rasterMask} from './mask-image-url-sizing';

const Component = () => {
	const frame = useCurrentFrame();
	const backgroundImage =
		frame === 0
			? 'image-set(url("' +
				rasterMask +
				'") 2x, url("' +
				spaceRaster32 +
				'") 1x)'
			: 'image-set(url("' + spaceRaster32 + '") 2x)';
	return (
		<AbsoluteFill
			style={{
				backgroundColor: '#ffbb40',
				backgroundImage,
				backgroundSize: frame === 0 ? '80px 80px' : 'auto',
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
	durationInFrames: 2,
} as const;
