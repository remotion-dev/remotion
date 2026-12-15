import {test, expect} from 'vitest';
import {page} from 'vitest/browser';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {
	mixedLayers,
	stackingContextSiblings,
} from './fixtures/stacking-context-siblings';
import {captureNativeReference, compareNativePixels} from './native-reference';
import {testImage} from './utils';

test('orders atomic stacking-context siblings', async () => {
	await page.viewport(
		stackingContextSiblings.width,
		stackingContextSiblings.height,
	);
	for (const frame of [0, 1]) {
		const still = await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: stackingContextSiblings,
			frame,
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const blob = await still.blob();

		await testImage({
			blob,
			testId: `stacking-context-siblings-${frame}`,
			threshold: 0,
			allowedMismatchedPixelRatio: 0,
		});
	}
});

test('paints captions above in-flow images and respects negative and grid layers', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	await page.viewport(mixedLayers.width, mixedLayers.height);
	for (let frame = 0; frame < mixedLayers.durationInFrames; frame++) {
		const reference = await captureNativeReference(mixedLayers, frame, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition: mixedLayers,
				frame,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
			'frame ' + frame,
		).toBe(0);
	}
});
