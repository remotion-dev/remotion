import {Img, useCurrentFrame, useVideoConfig} from 'remotion';
import {expect, test, vi} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectExactPixels} from './expect-native-pixels';
import {countNativePixels} from './native-reference';

const image = (
	density: number,
	clear: boolean | null,
	horizontal: boolean | null,
) => {
	const canvas = document.createElement('canvas');
	canvas.width = 164 * density;
	canvas.height = 296 * density;
	const ctx = canvas.getContext('2d')!;
	ctx.scale(density / 2, density / 2);
	ctx.fillStyle = 'black';
	ctx.fillRect(0, 0, 328, 592);
	ctx.fillStyle = 'white';
	if (horizontal) {
		for (let i = 0; i < 592; i += 32) ctx.fillRect(0, i, 328, 16);
	} else {
		for (let i = 0; i < 328; i += 32) ctx.fillRect(i, 0, 16, 592);
	}

	if (clear) ctx.clearRect(0, 0, 328, 592);
	return canvas.toDataURL();
};

// The stripes start 25% of the way across the excess width.
const croppedPhoto = () => {
	const canvas = document.createElement('canvas');
	canvas.width = 630;
	canvas.height = 444;
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = 'red';
	ctx.fillRect(0, 0, 630, 444);
	ctx.fillStyle = 'black';
	ctx.fillRect(96, 0, 246, 444);
	ctx.fillStyle = 'white';
	for (let y = 0; y < 444; y += 24) ctx.fillRect(96, y, 246, 12);
	return canvas.toDataURL();
};

const cropped = croppedPhoto();
const fractional = image(1.5, null, true);
const src = image(2, null, null);
const transparent = image(2, true, null);
const lowResolution = image(1, null, null);
const horizontalFull = image(2, false, true);
const horizontalLow = image(1, false, true);
// Each tilt has two frames. Compare the normal layout with either an
// unscaled bitmap at double layout size or a 1x source at normal size.
const tilts = [
	{turn: 'rotateY(20deg)', density: 2, horizontal: false},
	{turn: 'rotateY(-20deg)', density: 1, horizontal: false},
	{turn: 'rotateX(-20deg)', density: 2, horizontal: true},
	{turn: 'rotateX(20deg)', density: 1, horizontal: true},
	{turn: 'rotateX(-15deg) rotateY(20deg)', density: 2, horizontal: false},
	{turn: 'rotateX(15deg) rotateY(20deg)', density: 1, horizontal: false},
];
type PhotoLayout =
	| 'group'
	| 'fade'
	| 'masked'
	| 'painted'
	| 'clipped'
	| 'wrapped'
	| 'cover'
	| 'fractional'
	| 'direct'
	| 'nested'
	| 'label'
	| 'hidden'
	| 'small'
	| 'outside'
	| 'emptyImage'
	| 'emptyParent'
	| 'collapsed'
	| 'transparent';
const TiltedPhoto = ({variant}: {readonly variant: PhotoLayout}) => {
	const frame = useCurrentFrame();
	const {width, height} = useVideoConfig();
	if (variant === 'group') {
		return (
			<div style={{position: 'absolute', inset: 0, opacity: 0.6}}>
				<TiltedPhoto variant="wrapped" />
			</div>
		);
	}

	if (frame < 2) {
		// A transparent image must leave the filtered backdrop visible.
		return (
			<div style={{position: 'absolute', inset: 0, background: '#ff0000'}}>
				<div
					style={{
						position: 'absolute',
						left: -18,
						top: -84,
						width: 164,
						height: 296,
						transform: 'perspective(570px) rotateY(20deg) scale(1.375)',
						backdropFilter: 'brightness(0.5)',
					}}
				>
					{frame === 0 ? (
						<Img
							src={transparent}
							style={{width: '100%', height: '100%', display: 'block'}}
						/>
					) : null}
				</div>
			</div>
		);
	}

	const {
		turn,
		density: expected,
		horizontal: useHorizontal,
	} = tilts[Math.floor(frame / 2) - 1];
	const reference = frame % 2 === 1;
	const density = reference ? (variant === 'fractional' ? 1.5 : expected) : 1;
	const full = useHorizontal ? horizontalFull : src;
	const low = useHorizontal ? horizontalLow : lowResolution;
	const layout = {
		opacity: variant === 'fade' ? 0.6 : 1,
		maskImage:
			variant === 'masked'
				? 'linear-gradient(90deg, transparent 50%, black 50%)'
				: 'none',
		position: 'absolute',
		left: width / 2 - 82 * density,
		top: height / 2 - 148 * density,
		width: 164 * density,
		height: 296 * density,
		transform: `perspective(570px) ${turn} scale(${1.375 / density})`,
	} as const;
	if (variant === 'cover')
		return (
			<Img
				src={cropped}
				style={{
					...layout,
					objectFit: 'cover',
					objectPosition: '25% 50%',
					display: 'block',
				}}
			/>
		);
	if (variant === 'painted')
		return (
			<Img
				src={reference ? low : full}
				style={{
					...layout,
					backgroundColor: 'red',
					objectFit: 'cover',
					display: 'block',
				}}
			/>
		);
	if (variant === 'direct' || variant === 'fractional')
		return (
			<Img
				src={variant === 'fractional' ? fractional : full}
				style={{...layout, objectFit: 'cover', display: 'block'}}
			/>
		);
	const photo = (
		<Img
			src={reference && expected === 1 ? low : full}
			style={{
				clipPath: variant === 'emptyImage' ? 'inset(50%)' : 'none',
				width: '100%',
				height: '100%',
				objectFit: 'cover',
				display: 'block',
			}}
		/>
	);
	return (
		<div
			style={{...layout, overflow: variant === 'clipped' ? 'clip' : 'hidden'}}
		>
			{variant === 'clipped' ||
			variant === 'wrapped' ||
			variant === 'fade' ||
			variant === 'masked' ? (
				photo
			) : variant === 'nested' ? (
				<>
					<span />
					<div style={{position: 'absolute', inset: 0}}>
						<picture>{photo}</picture>
					</div>
				</>
			) : (
				<>
					<div
						style={{
							position: 'absolute',
							top: 120,
							color: 'white',
							font: 'bold 18px Arial',
						}}
					>
						Friday night
					</div>
					{variant !== 'label' && (
						<div
							style={{
								position: 'absolute',
								width: '100%',
								height: '100%',
								transform: variant === 'collapsed' ? 'scale(0)' : 'none',
								clipPath: variant === 'emptyParent' ? 'inset(0 60%)' : 'none',
								left: variant === 'outside' ? 400 : 0,
								...(variant === 'small' ? {width: 10, height: 10} : {}),
								visibility: variant === 'hidden' ? 'hidden' : 'visible',
								opacity: variant === 'transparent' ? 0 : 1,
							}}
						>
							{photo}
						</div>
					)}
				</>
			)}
		</div>
	);
};

const composition = {
	id: 'TiltedPhoto',
	width: 128,
	height: 128,
	component: () => <TiltedPhoto variant="wrapped" />,
	durationInFrames: 2 + tilts.length * 2,
	fps: 30,
};
test.runIf(server.browser === 'chromium')(
	'preserves image detail on tilted planes',
	async () => {
		const wide = {width: 640, height: 360};
		const render = async (
			frame: number,
			variant: PhotoLayout | null,
			size: {width: number; height: number} | null,
		) =>
			(
				await renderStillOnWeb({
					composition: {
						...composition,
						...size,
						component: () => <TiltedPhoto variant={variant ?? 'wrapped'} />,
					},
					frame,
					inputProps: {},
					licenseKey: 'free-license',
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		for (let frame = 0; frame < composition.durationInFrames; frame += 2) {
			const reference = await render(frame + 1, null, null);
			await expectExactPixels(
				composition,
				reference,
				await render(frame, null, null),
			);
			// The image may carry the transform or sit inside a layout wrapper.
			if (frame < 2) continue;
			for (const variant of ['direct', 'nested'] as const)
				await expectExactPixels(
					composition,
					reference,
					await render(frame, variant, null),
				);
		}

		// The 1.5x bitmap should match its intrinsic-size layout at the same projected size.
		await expectExactPixels(
			composition,
			await render(9, 'fractional', null),
			await render(8, 'fractional', null),
		);
		// Cropping the red margins must preserve the original sampling grid.
		await expectExactPixels(
			{...composition, ...wide},
			await render(8, 'fractional', wide),
			await render(8, 'cover', wide),
		);
		// Include the near edge in the viewport. It can suggest 2x even
		// when the far corner of a painted card is sampled at 1x.
		for (const variant of ['wrapped', 'clipped', 'painted'] as const) {
			await expectExactPixels(
				{...composition, ...wide},
				await render(9, variant, wide),
				await render(8, variant, wide),
			);
		}

		// At 60% opacity the alpha byte is exactly 153. A fade on the card
		// should preserve the same detail as a fade on its parent.
		await expectExactPixels(
			composition,
			await render(2, 'group', null),
			await render(2, 'fade', null),
		);

		// With the far edge at the origin, the mask and photo should
		// use the same 1x grid as a photo at layout resolution.
		await expectExactPixels(
			composition,
			await render(9, 'masked', null),
			await render(8, 'masked', null),
		);

		// The horizontal mask must span the full 2x source before projection.
		const draws = vi.spyOn(
			OffscreenCanvasRenderingContext2D.prototype,
			'drawImage',
		);
		try {
			await render(2, 'masked', null);
			const mask = draws.mock.calls.find(
				([source]) =>
					source instanceof HTMLImageElement &&
					source.src.startsWith('data:image/svg'),
			)?.[0];
			expect(
				mask instanceof HTMLImageElement && mask.naturalWidth,
			).toBeGreaterThanOrEqual(328);
		} finally {
			draws.mockRestore();
		}

		// An unrelated image must not change how the label is sampled.
		const label = await render(2, 'label', null);
		for (const variant of [
			'small',
			'hidden',
			'outside',
			'emptyImage',
			'emptyParent',
			'collapsed',
			'transparent',
		] as const)
			await expectExactPixels(
				composition,
				label,
				await render(2, variant, null),
			);
	},
);

test.runIf(server.browser === 'chromium')(
	'preserves backdrop blur on tilted photo cards',
	async () => {
		for (const rounded of [false, true]) {
			const render = async (withImage: boolean, blur: boolean) => {
				const card = {
					...composition,
					component: () => (
						<div
							style={{
								position: 'absolute',
								left: -18,
								top: -84,
								width: 164,
								height: 296,
								opacity: rounded ? 0.8 : 1,
								transform: 'perspective(570px) rotateY(20deg) scale(1.375)',
								background: 'linear-gradient(90deg,black 50%,white 50%)',
							}}
						>
							{withImage ? (
								<Img
									src={transparent}
									style={{
										position: 'absolute',
										inset: 0,
										width: '100%',
										height: '100%',
									}}
								/>
							) : null}
							<div
								style={{
									position: 'absolute',
									left: rounded ? 10 : 52,
									top: rounded ? 60 : 118,
									width: rounded ? 144 : 60,
									height: rounded ? 176 : 60,
									borderRadius: rounded ? 14 : 0,
									backdropFilter: blur
										? rounded
											? 'blur(4px)'
											: 'blur(40px)'
										: 'none',
								}}
							/>
						</div>
					),
				};
				return (
					await renderStillOnWeb({
						composition: card,
						frame: 0,
						inputProps: {},
						licenseKey: 'free-license',
						allowHtmlInCanvas: false,
					})
				).blob({format: 'png'});
			};

			const reference = await render(false, true);
			const actual = await render(true, true);
			const plain = await render(false, false);
			// Prove the reference actually contains blur before testing that
			// adding a transparent photo has no effect on it.
			expect(
				(await countNativePixels(reference, plain)).mismatchedPixels,
			).toBeGreaterThan(0);
			await expectExactPixels(composition, reference, actual);
		}
	},
);

test.runIf(server.browser === 'chromium')(
	'preserves vector detail when a tilted SVG matches its layout size',
	async () => {
		const renderSvg = async (width: number) => {
			// Same viewBox and CSS box. Intrinsic SVG size does not limit detail.
			const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${(width * 296) / 164}" viewBox="0 0 164 296"><path d="M0 80L164 216M0 216L164 80" stroke="black" stroke-width="0.75"/></svg>`;
			const still = await renderStillOnWeb({
				composition: {
					...composition,
					component: () => (
						<Img
							src={`data:image/svg+xml,${encodeURIComponent(svg)}`}
							style={{
								position: 'absolute',
								width: 164,
								height: 296,
								left: -18,
								top: -84,
								transform: 'perspective(570px) rotateY(20deg) scale(1.8)',
							}}
						/>
					),
				},
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			});
			return still.blob({format: 'png'});
		};

		await expectExactPixels(
			composition,
			await renderSvg(82),
			await renderSvg(164),
		);
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps the exact row count on a cropped 1.2x bitmap',
	async () => {
		const canvas = document.createElement('canvas');
		canvas.width = 120;
		canvas.height = 240;
		const ctx = canvas.getContext('2d')!;
		ctx.fillStyle = 'black';
		ctx.fillRect(0, 0, 120, 240);
		ctx.fillStyle = 'white';
		for (let y = 0; y < 240; y += 8) ctx.fillRect(0, y, 120, 4);

		const viewport = {...composition, width: 100, height: 130};
		// The visible crop is 112 source rows. Compare against the same
		// projection at intrinsic size, where the crop has no fractional units.
		const render = async (density: number, height: number, edge: boolean) => {
			const stripes = canvas.toDataURL();
			const still = await renderStillOnWeb({
				composition: {
					...viewport,
					height,
					component: () => (
						<Img
							src={stripes}
							style={{
								position: 'absolute',
								width: 100 * density,
								height: 200 * density,
								left: 50 - 50 * density,
								top: height / 2 - 100 * density,
								transform: edge
									? 'perspective(570px) rotateX(0.01deg) scale(1.7)'
									: `perspective(570px) rotateX(20deg) scale(${1.5 / density})`,
							}}
						/>
					),
				},
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			});
			return still.blob({format: 'png'});
		};

		await expectExactPixels(
			viewport,
			await render(1.2, 130, false),
			await render(1, 130, false),
		);
		// Row 156 sits outside the tight crop, but contributes to its last
		// visible row. Compare to the center of a taller viewport.
		ctx.fillStyle = 'black';
		ctx.fillRect(0, 0, 120, 240);
		ctx.fillStyle = 'white';
		ctx.fillRect(0, 156, 120, 1);
		const full = await createImageBitmap(await render(1, 110, true));
		const crop = new OffscreenCanvas(100, 102);
		crop.getContext('2d')!.drawImage(full, 0, -4);
		full.close();
		await expectExactPixels(
			{...viewport, height: 102},
			await crop.convertToBlob(),
			await render(1, 102, true),
		);
	},
);

const coverCard = ({
	clipPath,
	screen = false,
	width = 128,
	angle,
	height,
}: {
	clipPath: string;
	screen?: boolean;
	width?: number;
	angle: number;
	height: number;
}) => {
	const card = (url: string) => ({
		...composition,
		width: 160,
		height: Math.max(112, height + 40),
		component: () => (
			<div style={{position: 'absolute', inset: 0, background: 'black'}}>
				<div
					style={{
						position: 'absolute',
						left: 16,
						top: 20,
						width,
						height,
						transform: `perspective(220px) rotateY(${angle}deg)`,
						mixBlendMode: screen ? 'screen' : 'normal',
						opacity: screen ? 0.65 : 1,
						clipPath,
					}}
				>
					<Img
						src={url}
						style={{width: '100%', height: '100%', objectFit: 'cover'}}
					/>
				</div>
			</div>
		),
	});
	const render = async (url: string) =>
		(
			await renderStillOnWeb({
				composition: card(url),
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	return {card, render};
};

test.runIf(server.browser === 'chromium').for([
	{
		clipPath: 'polygon(0 0,65% 0,100% 100%,0 100%)',
		angle: 12,
		height: 72,
		screen: false,
	},
	{clipPath: 'none', angle: 12, height: 72, screen: false},
	{clipPath: 'none', angle: 12, height: 71, screen: false},
	{clipPath: 'none', angle: 0, height: 72, screen: false},
	{clipPath: 'none', angle: 12, height: 72, screen: true},
])(
	'reduces a cover crop before projecting a card at $angle degrees with clip-path $clipPath (height $height, screen $screen)',
	async ({clipPath, angle, height, screen}) => {
		// At height 71 the reduced crop spans 88.75 texels. Keep the same
		// aspect ratio on the control to preserve that edge. Reduction samples
		// halfway between each pair of two-pixel bands. Use an even contrast
		// so both software and hardware sampling give exactly 100.
		const source = document.createElement('canvas');
		source.width = 640;
		source.height = 480;
		const ctx = source.getContext('2d')!;
		ctx.fillRect(0, 0, 640, 480);
		ctx.fillStyle = '#c8c8c8';
		for (let y = 0; y < 480; y += 4) ctx.fillRect(0, y, 640, 2);
		const bands = source.toDataURL();
		source.width = clipPath === 'none' ? 160 : 128;
		source.height = height === 71 ? 120 : clipPath === 'none' ? 90 : 72;
		ctx.fillStyle = '#646464';
		ctx.fillRect(0, 0, source.width, source.height);
		const reduced = source.toDataURL();
		const {card, render} = coverCard({clipPath, angle, height, screen});
		await expectExactPixels(
			card(reduced),
			await render(reduced),
			await render(bands),
		);
	},
);

test.runIf(server.browser === 'chromium').for([
	{angle: 0, clipPath: 'none', portrait: false},
	{angle: 12, clipPath: 'none', portrait: true},
	{angle: 12, portrait: false, clipPath: 'none'},
	{angle: 12, portrait: false, clipPath: 'polygon(0 0,65% 0,100% 100%,0 100%)'},
])(
	'keeps the denser fitted axis when a cover crop rounds down at $angle degrees with $clipPath (portrait $portrait)',
	async ({angle, clipPath, portrait}) => {
		// Both sources fit to 128 × 85 (85 × 128 in portrait). The clipped
		// axis sets the same density, 428 / 85, even as the other axis changes.
		const {card, render} = coverCard({
			clipPath,
			angle,
			width: portrait ? 71 : 128,
			height: portrait ? 128 : 71,
		});
		const bands = (length: number) => {
			const source = document.createElement('canvas');
			source.width = portrait ? 428 : length;
			source.height = portrait ? length : 428;
			const ctx = source.getContext('2d')!;
			ctx.fillRect(0, 0, source.width, source.height);
			ctx.fillStyle = 'white';
			for (let pos = 0; pos < 428; pos += 26) {
				if (portrait) ctx.fillRect(pos, 0, 13, length);
				else ctx.fillRect(0, pos, length, 13);
			}

			return source.toDataURL();
		};

		const first = bands(640);
		await expectExactPixels(
			card(first),
			await render(first),
			await render(bands(641)),
		);
	},
);
