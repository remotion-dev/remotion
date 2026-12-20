import {AbsoluteFill, Img, useCurrentFrame} from 'remotion';
import {rasterMask} from './mask-image-url-sizing';

const Component = () => {
	const frame = useCurrentFrame();
	// The filename includes a comma that must stay inside the URL.
	const src = frame < 2 ? rasterMask : '/mask-linear-gradient(red,blue).png';
	const image = `url("${src}")`;
	const shade =
		frame < 2
			? 'linear-gradient(transparent 50%, black 50%)'
			: frame === 2
				? 'linear-gradient(270deg, #00bbaa 25%, transparent 25% 75%, #6043ee 75%)'
				: 'linear-gradient(0deg, #00bbaa 25%, transparent 25% 75%, #6043ee 75%)';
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
		{
			backgroundImage: `linear-gradient(rgba(0,0,0,.5),rgba(0,0,0,.5)), ${image}`,
		},
	];

	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<Img src={src} style={{display: 'none'}} />
			{cases.map((style, i) => (
				<div
					key={JSON.stringify(style)}
					style={{
						position: 'absolute',
						width: 96,
						height: 64,
						boxSizing: 'border-box',
						left: 8 + (i % 3) * 112 + (frame % 2),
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
	durationInFrames: 4,
} as const;
