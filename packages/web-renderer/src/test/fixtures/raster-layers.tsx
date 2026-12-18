import {AbsoluteFill, Img, useCurrentFrame} from 'remotion';
import {rasterMask} from './mask-image-url-sizing';

const image = `url("${rasterMask}")`;
const shade = 'linear-gradient(transparent 50%, black 50%)';
const cases: React.CSSProperties[] = [
	{backgroundImage: `${shade}, ${image}`},
	{
		backgroundImage: `${image}, ${shade}`,
		backgroundSize: '32px 32px, cover',
		backgroundPosition: 'right center, left top',
	},
	{
		backgroundImage: `${image}, ${image}`,
		backgroundPosition: 'left top, right bottom',
		backgroundSize: '32px 32px, 48px 48px',
	},
	{
		backgroundImage: `none, ${shade}, ${image}`,
		backgroundSize: '32px 32px, 100% 100%',
		backgroundRepeat: 'repeat, no-repeat',
	},
	{
		backgroundImage: `${shade}, ${image}`,
		padding: 8,
		backgroundClip: 'content-box, border-box',
		backgroundOrigin: 'content-box, border-box',
	},
	{backgroundImage: `linear-gradient(rgba(0,0,0,.5),rgba(0,0,0,.5)), ${image}`},
];
const Component = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<Img src={rasterMask} style={{display: 'none'}} />
			{cases.map((style, i) => (
				<div
					key={i}
					style={{
						position: 'absolute',
						width: 96,
						height: 64,
						boxSizing: 'border-box',
						left: 8 + (i % 3) * 112 + frame,
						top: 8 + Math.floor(i / 3) * 80,
						backgroundColor: '#fd9240',
						backgroundSize: '100% 100%',
						backgroundRepeat: 'no-repeat',
						imageRendering: 'pixelated',
						...style,
					}}
				/>
			))}
		</AbsoluteFill>
	);
};
export const rasterLayers = {
	component: Component,
	id: 'RasterLayers',
	width: 336,
	height: 160,
	fps: 30,
	durationInFrames: 2,
} as const;
