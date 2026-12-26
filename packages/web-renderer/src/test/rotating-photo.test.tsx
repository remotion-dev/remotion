import '../symbol-dispose';
import {Img} from 'remotion';
import {expect, test} from 'vitest';
import {server} from 'vitest/browser';
import {renderStillOnWeb} from '../render-still-on-web';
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
		const render = async (caption: boolean, sibling?: 'hidden' | 'behind') =>
			(
				await renderStillOnWeb({
					composition: {
						id: 'PhotoCaption',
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
						),
					},
					frame: 0,
					inputProps: {},
					allowHtmlInCanvas: false,
					licenseKey: 'free-license',
				})
			).blob({format: 'png'});
		const reference = await render(false);
		expect(
			(await compareNativePixels(reference, await render(false, 'behind')))
				.mismatchedPixels,
		).toBe(0);
		expect(
			(await compareNativePixels(reference, await render(false, 'hidden')))
				.mismatchedPixels,
		).toBe(0);
		expect(
			(await compareNativePixels(reference, await render(true)))
				.mismatchedPixels,
		).toBe(0);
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
