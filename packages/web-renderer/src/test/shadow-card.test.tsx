import {expect, test} from 'vitest';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {shadowCard} from './fixtures/shadow-card';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('matches Chromium when fading a card with inset and outer shadows', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	for (let frame = 0; frame < shadowCard.durationInFrames; frame++) {
		const reference = await captureNativeReference(shadowCard, frame, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition: shadowCard,
				frame,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	}
});
