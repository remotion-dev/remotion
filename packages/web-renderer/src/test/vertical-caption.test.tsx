import {expect, test} from 'vitest';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {
	verticalCaption,
	verticalTextFontReady,
} from './fixtures/vertical-caption';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('vertical captions match browser shaping and placement', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	await verticalTextFontReady;
	for (let frame = 0; frame < verticalCaption.durationInFrames; frame++) {
		const reference = await captureNativeReference(verticalCaption, frame, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition: verticalCaption,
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
