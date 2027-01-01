import {expect, test} from 'vitest';
import {page} from 'vitest/browser';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectExactPixels, makeNativeGrid} from './expect-native-pixels';
import {scaledTextMask} from './fixtures/text/scaled-text-mask';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('samples scaled gradient captions at device resolution', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	// Preserve the 256×192 viewport in a single row. Moving a caption to
	// another row changes Chromium's subpixel sampling of the gradient.
	const grid = makeNativeGrid(
		{
			columns: 4,
			cases: [0, 1, 2, 3].map((frame) => ({
				composition: {...scaledTextMask, width: 256, height: 192},
				frame,
			})),
		},
		'transparent',
	);
	const {innerWidth, innerHeight} = window;
	t.onTestFinished(() => page.viewport(innerWidth, innerHeight));
	await page.viewport(grid.width, grid.height);
	const reference = await captureNativeReference(grid, 0, {
		omitBackground: true,
	});
	const actual = await renderStillOnWeb({
		composition: grid,
		frame: 0,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	await expectExactPixels(grid, reference, await actual.blob({format: 'png'}));
});

test.for([1, 0.75])(
	'keeps the scaled mask aligned at opacity %f',
	async (opacity, t) => {
		if (t.task.file.projectName !== 'chromium') return t.skip();
		const render = async (left: number) =>
			(
				await renderStillOnWeb({
					composition: {
						...scaledTextMask,
						width: 360,
						height: 200,
						component: () => (
							<div
								style={{
									position: 'absolute',
									left,
									top: 52,
									width: 220,
									height: 88,
									font: 'bold 28px/88px Arial',
									textAlign: 'center',
									transform: 'scale(1.1)',
									opacity,
									backgroundColor: 'red',
									backgroundClip: 'text',
									color: 'transparent',
								}}
							>
								Title card
							</div>
						),
					},
					frame: 0,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		const ref = await render(36);
		expect(
			(await compareNativePixels(ref, await render(36.375))).mismatchedPixels,
		).toBe(0);
		expect(
			(await compareNativePixels(ref, await render(36.5))).mismatchedPixels,
		).toBeGreaterThan(0);
	},
);
