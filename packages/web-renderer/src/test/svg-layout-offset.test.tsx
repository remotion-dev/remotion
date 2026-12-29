import {test, expect} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {svgLayoutOffset, svgLayerEdges} from './fixtures/svg-layout-offset';
import {countNativePixels, matchesWithRgbRounding} from './native-reference';

test.runIf(server.browser === 'chromium')(
	'aligns inline SVG viewports before transforming their parents',
	async () => {
		const blob = await (
			await renderStillOnWeb({
				composition: svgLayoutOffset,
				frame: 2,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		// Native Chrome at frame 2. Compare decoded pixels, including antialiased edges.
		const reference = await (
			await fetch(new URL('./fixtures/svg-layout-offset.png', import.meta.url))
		).blob();
		expect((await countNativePixels(reference, blob)).mismatchedPixels).toBe(0);
	},
);

test.runIf(server.browser === 'chromium').each([
	[0, new URL('./fixtures/svg-layer-edges-0.png', import.meta.url)],
	[2, new URL('./fixtures/svg-layer-edges-2.png', import.meta.url)],
] as const)(
	'preserves the scaled opacity edge and individual SVG translate at frame %i',
	async (frame, url) => {
		const blob = await (
			await renderStillOnWeb({
				composition: svgLayerEdges,
				frame,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		const reference = await (await fetch(url)).blob();
		expect(await matchesWithRgbRounding(reference, blob, 1)).toBe(true);
	},
);

test.runIf(server.browser === 'chromium')(
	'separates an inherited translate from the SVG layout origin inside an opacity layer',
	async () => {
		const render = async (offset: number) =>
			(
				await renderStillOnWeb({
					composition: {
						id: 'TranslatedIcon',
						fps: 30,
						durationInFrames: 1,
						width: 64,
						height: 40,
						component: () => (
							<div
								style={{
									position: 'absolute',
									inset: 0,
									translate: '0.5px 0.5px',
								}}
							>
								<div style={{position: 'absolute', inset: 0, opacity: 0.8}}>
									<svg
										width={48}
										height={24}
										style={{position: 'absolute', left: offset, top: offset}}
									>
										<rect x={6} y={4} width={30} height={16} fill="white" />
									</svg>
								</div>
							</div>
						),
					},
					frame: 0,
					inputProps: {},
					licenseKey: 'free-license',
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		// The client rect at 0.5px is integral, but Chrome snaps before translation.
		const reference = await render(1);
		for (const offset of [0.5, 0.75]) {
			expect(
				(await countNativePixels(reference, await render(offset)))
					.mismatchedPixels,
			).toBe(0);
		}
	},
);
