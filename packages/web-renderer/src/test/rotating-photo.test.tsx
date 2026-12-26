import '../symbol-dispose';
import {Img, useCurrentFrame} from 'remotion';
import {expect, test} from 'vitest';
import {server} from 'vitest/browser';
import {renderFramesOnWeb, renderStillOnWeb} from '../render-still-on-web';
import {expectNativePixels} from './expect-native-pixels';
import {makePattern} from './fixtures/image-downscale';
import {compareNativePixels} from './native-reference';

test.runIf(server.browser === 'chromium')(
	'samples rotated photos inside the mask',
	async () => {
		const src = makePattern(true);
		const variants = [
			'gradient',
			'clip',
			'composited child',
			'fractional origin',
			'fractional cover',
			'caption',
		];
		// The opaque interior isolates photo sampling from antialiased mask edges.
		await expectNativePixels({
			columns: 3,
			cases: variants.map((variant, index) => {
				const angle = variant === 'clip' ? -15 : 15;

				const gradient = angle > 0;
				return {
					frame: 0,
					composition: {
						width: 48,
						height: 48,
						durationInFrames: 1,
						fps: 30,
						id: 'RotatedPhoto' + index,
						component: () => {
							return (
								<div
									style={{
										position: 'absolute',
										left: variant.startsWith('fractional') ? -167.5 : -168,
										top: -96,
										width: 384,
										height: 240,
										transform: 'rotate(' + angle + 'deg)',
										...(gradient
											? {
													maskImage:
														'linear-gradient(90deg, transparent,black 20%,black 80%,transparent)',
												}
											: {clipPath: 'inset(4px round 8px)'}),
									}}
								>
									<Img
										src={src}
										style={{
											transform:
												variant === 'composited child'
													? 'translateZ(0)'
													: 'none',
											objectFit:
												variant === 'fractional cover' ? 'cover' : 'fill',
											width: '100%',
											height: '100%',
										}}
									/>
									{variant === 'caption' ? (
										<div style={{position: 'absolute', bottom: 0}}>Caption</div>
									) : null}
								</div>
							);
						},
					},
				};
			}),
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps a clipped photo aligned with an image sibling or an out-of-clip caption',
	async () => {
		const src = makePattern(true);
		const PhotoCaption = () => {
			const frame = useCurrentFrame();
			const sibling = frame === 1 ? 'behind' : frame === 2 ? 'hidden' : null;
			const caption = frame === 3;
			return (
				<div
					style={{
						position: 'absolute',
						left: 36.5,
						top: 30.5,
						width: 192,
						height: 120,
						transform: 'rotate(9deg)',
						clipPath: 'inset(6px 6px 40px round 16px)',
					}}
				>
					{sibling ? (
						<Img
							src={src}
							style={{
								display: sibling === 'hidden' ? 'none' : 'block',
								position: 'absolute',
								width: '100%',
								height: '100%',
							}}
						/>
					) : null}
					<Img
						src={src}
						style={{position: 'absolute', width: '100%', height: '100%'}}
					/>
					{caption ? (
						<div
							style={{
								position: 'absolute',
								bottom: 4,
								font: '16px Arial',
							}}
						>
							Caption
						</div>
					) : null}
				</div>
			);
		};

		// Export a single timeline so all variants share the same decoded photo.
		const batch = await renderFramesOnWeb({
			composition: {
				id: 'PhotoCaption',
				width: 264,
				height: 180,
				durationInFrames: 4,
				fps: 30,
				component: PhotoCaption,
			},
			frames: [0, 1, 2, 3],
			inputProps: {},
			allowHtmlInCanvas: false,
			licenseKey: 'free-license',
		});
		const reference = await batch[0].blob({format: 'png'});
		for (const [i, variant] of ['behind', 'hidden', 'caption'].entries()) {
			const actual = await batch[i + 1].blob({format: 'png'});
			expect(
				(await compareNativePixels(reference, actual)).mismatchedPixels,
				variant,
			).toBe(0);
		}
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps the local caption pivot when an oversized card falls back',
	async () => {
		const src = makePattern(true);
		const render = async (photo: boolean) =>
			(
				await renderStillOnWeb({
					composition: {
						id: 'WidePhoto',
						width: 264,
						height: 180,
						durationInFrames: 1,
						fps: 30,
						component: () => (
							<div
								style={{
									position: 'absolute',
									left: 36.5,
									top: 30.5,
									width: 4200,
									height: 120,
									transformOrigin: 'top left',
									transform: 'rotate(9deg)',
									clipPath: 'inset(0 round 8px)',
								}}
							>
								{photo ? (
									<Img
										src={src}
										style={{
											position: 'absolute',
											visibility: 'hidden',
											width: '100%',
											height: '100%',
										}}
									/>
								) : (
									<div />
								)}
								<div
									style={{
										position: 'absolute',
										left: 20,
										top: 32,
										font: '16px/21px Arial',
									}}
								>
									Wide caption
								</div>
							</div>
						),
					},
					frame: 0,
					inputProps: {},
					allowHtmlInCanvas: false,
					licenseKey: 'free-license',
				})
			).blob({format: 'png'});
		expect(
			(await compareNativePixels(await render(false), await render(true)))
				.mismatchedPixels,
		).toBe(0);
	},
);

test
	.runIf(server.browser === 'chromium')
	.each([
		'border',
		'overlay',
		'nested overlay',
		'masked overlay',
		'masked photo',
		'quarter turn',
		'content-box',
		'fill-box',
		'scrollTop',
		'scrollLeft',
	] as const)('keeps the photo, mask and %s on the same grid', async (mode) => {
	const src = makePattern(true);
	const render = async (control: boolean) => {
		const primary = mode === 'masked photo';
		const masked = mode === 'masked overlay';
		const overlay = masked || mode === 'overlay' || mode === 'nested overlay';
		const inset = mode === 'content-box' || mode === 'fill-box';
		const border =
			primary ||
			inset ||
			mode === 'border' ||
			mode === 'quarter turn' ||
			overlay;
		const decoration = (
			<div style={{position: 'absolute', inset: 0, border: '8px solid red'}} />
		);
		const shift = control && border && !inset && !masked && !primary ? 0.5 : 0;
		return (
			await renderStillOnWeb({
				composition: {
					id: 'CardGrid',
					width: 264,
					height: 180,
					fps: 30,
					durationInFrames: 1,
					component: () => (
						<div
							ref={(node) => {
								if (node && !border)
									Object.defineProperty(node, mode, {
										configurable: true,
										value: 0.5,
									});
							}}
							style={{
								position: 'absolute',
								left: 36.5 + shift,
								top: 30.5 + shift,
								width: 192,
								height: 120,
								boxSizing: 'border-box',
								transformBox: inset && !control ? mode : 'border-box',
								transformOrigin: inset
									? control
										? '8px 8px'
										: '0 0'
									: 'center',
								border: border && !overlay ? '8px solid red' : 'none',
								overflow: 'hidden',
								transform:
									mode === 'quarter turn' || masked || primary
										? 'rotate(90deg)'
										: 'rotate(9deg)',
								clipPath: 'inset(2px round 16px)',
							}}
						>
							<Img
								src={src}
								style={{
									width: '100%',
									height: '100%',
									maskImage: primary
										? 'linear-gradient(black,black)'
										: undefined,
									willChange: primary && control ? 'transform' : undefined,
								}}
							/>
							{masked ? (
								<div
									style={{
										position: 'absolute',
										inset: 0,
										maskImage: 'linear-gradient(black,black)',
										willChange: control ? 'transform' : 'auto',
										border: '8px solid red',
									}}
								/>
							) : mode === 'overlay' ? (
								decoration
							) : mode === 'nested overlay' ? (
								<div style={{position: 'absolute', inset: 0}}>{decoration}</div>
							) : null}
							{/* Force a local capture for the scrolled control without adding paint. */}
							{control && !border ? (
								<div
									style={{
										position: 'absolute',
										inset: 0,
										willChange: 'transform',
									}}
								/>
							) : null}
						</div>
					),
				},
				frame: 0,
				inputProps: {},
				allowHtmlInCanvas: false,
				licenseKey: 'free-license',
			})
		).blob({format: 'png'});
	};

	expect(
		(await compareNativePixels(await render(false), await render(true)))
			.mismatchedPixels,
	).toBe(0);
});
