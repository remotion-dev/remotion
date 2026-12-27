import {useMemo} from 'react';
import {AbsoluteFill, Img, useCurrentFrame} from 'remotion';

const makePattern = (stripes: boolean) => {
	const canvas = document.createElement('canvas');
	canvas.width = 512;
	canvas.height = 320;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Missing 2D context');
	if (stripes) {
		ctx.fillStyle = 'black';
		ctx.fillRect(0, 0, 512, 320);
		ctx.fillStyle = 'white';
		for (let x = 0; x < 512; x += 64) ctx.fillRect(x, 0, 32, 320);
		return canvas.toDataURL();
	}

	ctx.fillStyle = '#153457';
	ctx.fillRect(0, 0, 512, 320);
	ctx.fillStyle = '#ffb92e';
	for (let x = 0; x < 512; x += 5) ctx.fillRect(x, 0, 2, 320);
	ctx.fillStyle = '#25bfcf';
	for (let y = 0; y < 320; y += 7) ctx.fillRect(0, y, 512, 2);
	return canvas.toDataURL();
};

export const makeImage = () => makePattern(false);

const fractional = {left: 16.375, top: 16.625, width: 159.75, height: 119.75};
export const magnifiedCrops = [
	{objectFit: 'none', objectPosition: 'left top'},
	{objectFit: 'none', objectPosition: 'right bottom'},
	{objectFit: 'cover', objectPosition: 'left top', width: 400, height: 320},
] as const;

const transformed = [
	'scale(0.5)',
	'scale(0.75)',
	'scale(1.25)',
	'scale(1.5)',
	'rotate(90deg)',
	'rotate(-90deg)',
	'rotate(180deg)',
].map((transform) => ({
	left: 16.375,
	top: 16.625,
	objectFit: 'cover' as const,
	transform,
}));

// Move a half-scale crop, then vary the width of a quarter-turn crop.
const fractionalCovers = [
	...Array.from({length: 8}, (_, index) => ({
		left: index < 4 ? 16 + index / 4 : 144.625,
		top: 16.625,
		width: index < 4 ? 159.5 : 159 + (index % 4) / 4,
		height: index < 4 ? 120 : 119.75,
		objectFit: 'cover' as const,
		transform: index < 4 ? 'scale(0.5)' : 'rotate(90deg)',
		transformOrigin: '0 0',
	})),
	// A natural-size image can still move between layout pixels.
	{
		left: -159.5,
		top: -83.5,
		width: 512,
		height: 320,
		objectFit: 'cover' as const,
		transform: 'rotate(90deg)',
	},
	{left: 4.5, top: 4.25, width: 512, height: 320},
];

const cases = [
	{width: 128, height: 80},
	{},
	{objectFit: 'contain'},
	{objectFit: 'cover'},
	{objectFit: 'cover', height: 80, objectPosition: '0% 0%'},
	{objectFit: 'cover', width: 137, height: 117, objectPosition: '100% 100%'},
	{objectFit: 'cover', objectPosition: '20.339% 50%'},
	{...fractional, objectFit: 'fill'},
	{...fractional, objectFit: 'contain'},
	{...fractional, objectFit: 'none'},
	{...fractional, objectFit: 'scale-down'},
	{...fractional, transform: 'translateX(1px)'},
	{...fractional, objectFit: 'contain', transform: 'translateY(-6px)'},
	{...fractional, objectFit: 'cover', transform: 'translate(-4px, 7px)'},
	...transformed,
	{...transformed[2], transformOrigin: '0 0'},
	{...transformed[2], transformOrigin: '0 0'},
	{...transformed[2], transformOrigin: '0 0', borderRadius: 24},
	{
		...transformed[2],
		transformOrigin: '0 0',
		borderRadius: 24,
		left: 16,
		top: 17,
	},
] as const;

export const ImageDownscale = ({
	source,
	magnified,
}: {
	readonly source: string | null;
	readonly magnified: boolean | null;
}) => {
	const frame = useCurrentFrame();
	const faded = frame === 42 || frame === 43;
	const src = useMemo(() => source ?? makePattern(faded), [source, faded]);
	if (faded) {
		const offset = frame === 42 ? 18 : 18.4;
		return (
			<AbsoluteFill style={{backgroundColor: 'black'}}>
				<div
					style={{
						position: 'absolute',
						left: offset,
						top: offset,
						width: 64,
						height: 64,
						transform: 'scale(1.5)',
						opacity: 0.5,
					}}
				>
					<div style={{overflow: 'hidden', width: 64, height: 64}}>
						<Img
							src={src}
							style={{
								display: 'block',
								width: 64,
								height: 64,
								objectFit: 'cover',
							}}
						/>
					</div>
				</div>
			</AbsoluteFill>
		);
	}

	// Repeat the transforms on a wrapper around an otherwise untransformed image.
	const parent = transformed[frame - cases.length];
	if (parent) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: parent.left,
						top: parent.top,
						width: 160,
						height: 120,
						transform: parent.transform,
					}}
				>
					<Img
						src={src}
						style={{
							position: 'absolute',
							inset: 0,
							width: '100%',
							height: '100%',
							objectFit: 'cover',
						}}
					/>
				</div>
			</AbsoluteFill>
		);
	}

	return (
		<AbsoluteFill
			style={{
				backgroundColor: 'white',
				transform: frame === 22 ? 'rotate(180deg)' : undefined,
			}}
		>
			<Img
				src={src}
				style={{
					position: 'absolute',
					left: 16,
					top: 16,
					width: 160,
					height: 120,
					...(magnified
						? magnifiedCrops[frame]
						: (cases[frame] ??
							fractionalCovers[frame - cases.length - transformed.length])),
				}}
			/>
			{/* The 2× export magnifies the main crop but shrinks these cover images.
			    Their aspect ratio gives a fractional fitted width before scaling. */}
			{magnified && frame === 2
				? ['left', 'center', 'right'].map((objectPosition, index) => (
						<Img
							key={objectPosition}
							src={src}
							style={{
								position: 'absolute',
								left: 16 + index * 40,
								top: 2,
								width: 16,
								height: 11,
								objectFit: 'cover',
								objectPosition,
							}}
						/>
					))
				: null}
			{/* The default-fit image starts halfway across the last cover case. */}
			{frame === 40 ? (
				<Img
					src={src}
					style={{
						position: 'absolute',
						left: 0.5,
						top: -83.5,
						transform: 'rotate(90deg)',
					}}
				/>
			) : null}
		</AbsoluteFill>
	);
};

export const imageDownscale = {
	id: 'image-downscale',
	component: () => <ImageDownscale source={null} magnified={null} />,
	width: 192,
	height: 152,
	fps: 30,
	durationInFrames:
		cases.length + transformed.length + fractionalCovers.length + 2,
} as const;

// The crop starts between layout pixels inside a transformed parent.
const TransformedImageCrop = () => {
	const frame = useCurrentFrame();
	const src = useMemo(makeImage, []);
	if (frame >= 3) {
		// Both positions snap to the same pivot. Crop to the central 48px
		// so edge antialiasing cannot hide a shift in the photo itself.
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: frame === 3 ? -36 : -36.375,
						top: -36,
						width: 120,
						height: 120,
						transform: 'rotate(7deg) scale(1.18)',
					}}
				>
					<Img
						src={src}
						style={{
							width: '100%',
							height: '100%',
							objectFit: 'cover',
							objectPosition: '62% center',
						}}
					/>
				</div>
			</AbsoluteFill>
		);
	}

	if (frame === 2) {
		// Show the right edge of a 400 × 320 source crop enlarged to 800 × 640.
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: -768,
						top: 0,
						width: 200,
						height: 160,
						transform: 'scale(4)',
						transformOrigin: '0 0',
					}}
				>
					<Img
						src={src}
						style={{
							width: '100%',
							height: '100%',
							objectFit: 'cover',
							objectPosition: 'left top',
						}}
					/>
				</div>
			</AbsoluteFill>
		);
	}

	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: -36.625,
					top: -36.625,
					width: 120,
					height: 120,
					transform: frame === 0 ? 'scale(2)' : 'rotate(90deg)',
				}}
			>
				<Img
					src={src}
					style={{
						position: 'absolute',
						left: 16.375,
						top: 16.625,
						width: 88,
						height: 88,
						objectFit: 'cover',
					}}
				/>
			</div>
		</AbsoluteFill>
	);
};

export const transformedImageCrop = {
	id: 'TransformedImageCrop',
	component: TransformedImageCrop,
	width: 48,
	height: 48,
	durationInFrames: 5,
	fps: 30,
} as const;
