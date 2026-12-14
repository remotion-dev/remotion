import {expect, test} from 'vitest';
import {page} from 'vitest/browser';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {largePreserve3DContext} from './fixtures/large-preserve-3d-context';
import {perspectiveHorizon} from './fixtures/perspective-horizon';
import {preserve3dAxisAligned, preserve3dRotated} from './fixtures/preserve-3d';
import {captureNativeReference, compareNativePixels} from './native-reference';
import {testImage} from './utils';

test(
	'orders preserve-3d planes like native paint',
	{timeout: 60_000},
	async (t) => {
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		for (const composition of [
			largePreserve3DContext,
			preserve3dAxisAligned,
			perspectiveHorizon,
		]) {
			const reference = await captureNativeReference(composition, 0, {
				omitBackground: false,
			});
			const actual = await (
				await renderStillOnWeb({
					composition,
					frame: 0,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});

			expect(
				(await compareNativePixels(reference, actual)).mismatchedPixels,
				composition.id,
			).toBe(0);
		}
	},
);

test('renders rotated preserve-3d scenes and perspective', async () => {
	await page.viewport(1280, 720);
	const blob = await (
		await renderStillOnWeb({
			composition: preserve3dRotated,
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});

	await testImage({blob, testId: 'preserve-3d-rotated'});
});
