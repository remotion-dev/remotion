import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {rasterMask} from './mask-image-url-sizing';

export const maskImageSetScene = (reference: boolean) => {
	const Component = () => {
		const stacked = useCurrentFrame() === 1;
		const source = reference
			? `url("${rasterMask}")`
			: stacked
				? `image-set(url("/unselected.png") 1x type("image/unsupported"), url("${rasterMask}") 2x type("image/png"))`
				: `image-set(url("${rasterMask}") 2x)`;
		return (
			<AbsoluteFill style={{backgroundColor: '#ffbb40'}}>
				<AbsoluteFill
					style={{
						backgroundColor: '#275cf5',
						maskImage: stacked
							? `${source},linear-gradient(90deg,black 25%,transparent 25%)`
							: source,
						maskSize: stacked
							? '64px 32px, auto'
							: reference
								? '8px 4px'
								: 'auto',
						maskPosition: 'center',
					}}
				/>
			</AbsoluteFill>
		);
	};

	return {
		component: Component,
		id: reference ? 'mask-image-set-reference' : 'mask-image-set',
		width: 320,
		height: 160,
		fps: 25,
		durationInFrames: 2,
	};
};

export const maskImageSet = maskImageSetScene(false);

const values = [
	[
		'same-origin-token',
		'image-set(url("/mask-linear-gradient(red,blue).png") 1x)',
		'url("/mask-linear-gradient(red,blue).png")',
	],
	[
		'cross-origin-token',
		'image-set(url("https://example.com/linear-gradient(red,blue).png") 1x)',
		null,
	],
	[
		'nested-gradient',
		'image-set(linear-gradient(black, transparent) 1x)',
		null,
	],
	[
		'ordinary-image-set',
		'image-set(url("/mask-alpha)tile.png") 1x)',
		'url("/mask-alpha)tile.png")',
	],
] as const;
export const maskImageSets = values.flatMap(([id, value, reference]) =>
	[false, true].map((multiple) => {
		const maskImage = multiple ? `${value}, none` : value;
		const Component = () => (
			<AbsoluteFill style={{backgroundColor: 'red', maskImage}} />
		);
		return {
			reference: reference && multiple ? `${reference}, none` : reference,
			maskImage,
			composition: {
				component: Component,
				id: `mask-image-set-${id}-${multiple ? 'multiple' : 'single'}`,
				width: 40,
				height: 24,
				fps: 25,
				durationInFrames: 1,
			},
		};
	}),
);
