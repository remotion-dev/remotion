import {expect, test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {scalePrecomposeFixture, scaledFade} from './fixtures/scale-precompose';
import {countNativePixels} from './native-reference';
import {testImage} from './utils';

test('scale rendering with 3D transform precompose', async () => {
	// Render with large scale value
	const blob10x = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: scalePrecomposeFixture,
			frame: 0,
			inputProps: {},
			scale: 10,
		})
	).blob({format: 'png'});

	// Visual regression test
	await testImage({blob: blob10x, testId: 'scale-precompose-10x'});

	// Verify the blob was created successfully
	expect(blob10x.size).toBeGreaterThan(0);
});

test.runIf(server.browser === 'chromium')(
	'aligns a scaled translucent caption to its layout origin on both axes',
	async () => {
		const render = async (
			frame: number,
			integral: boolean,
			translate: string,
			direct = false,
		) =>
			(
				await renderStillOnWeb({
					composition: scaledFade,
					frame,
					inputProps: {
						integral,
						direct,
						translate,
						inherited: frame === 1 || frame === 6,
					},
					licenseKey: 'free-license',
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		// Moving the same translation to a parent must preserve the glyph baseline.
		const shift = '0 0.5px';
		const parent = await render(0, true, shift, true);
		const self = await render(0, true, shift);
		expect((await countNativePixels(self, parent)).mismatchedPixels).toBe(0);
		// Match the whole-pixel layout control while retaining CSS translations.
		for (const frame of [1, 2, 3, 5, 6, 7]) {
			const translate =
				frame === 6
					? '0.5px 0.5px'
					: [1, 3, 5].includes(frame)
						? '0.4px 0.4px'
						: 'none';
			const expected = await render(frame, true, translate);
			const actual = await render(frame, false, translate);
			expect(
				(await countNativePixels(expected, actual)).mismatchedPixels,
				'frame ' + frame,
			).toBe(0);
		}
	},
);
