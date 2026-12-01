import {expect, test} from 'vitest';
import {page} from 'vitest/browser';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {largePreserve3DContext} from './fixtures/large-preserve-3d-context';
import {preserve3dAxisAligned, preserve3dRotated} from './fixtures/preserve-3d';
import {captureNativeReference, compareNativePixels} from './native-reference';
import {testImage} from './utils';

test('orders preserve-3d planes like native paint', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	for (const {composition, frame} of [
		{composition: largePreserve3DContext, frame: 0},
		{composition: largePreserve3DContext, frame: 1},
		{composition: preserve3dAxisAligned, frame: 0},
	]) {
		const reference = await captureNativeReference(composition, frame, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition,
				frame,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});

		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
			`${composition.id} frame ${frame}`,
		).toBe(0);
	}
});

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
