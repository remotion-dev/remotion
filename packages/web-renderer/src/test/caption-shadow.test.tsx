import {expect, test} from 'vitest';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {captionShadow} from './fixtures/text/caption-shadow';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('text shadows retain their own opacity with transparent and translucent fills', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	for (let frame = 0; frame < captionShadow.durationInFrames; frame++) {
		const reference = await captureNativeReference(captionShadow, frame, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition: captionShadow,
				frame,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	}
});
