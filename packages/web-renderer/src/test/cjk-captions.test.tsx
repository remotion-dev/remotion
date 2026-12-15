import {expect, test} from 'vitest';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {cjkCaptions} from './fixtures/text/justified-cjk-captions';
import {captureNativeReference, compareNativePixels} from './native-reference';
test('positions wrapped and justified CJK captions', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	for (let frame = 0; frame < cjkCaptions.durationInFrames; frame++) {
		const reference = await captureNativeReference(cjkCaptions, frame, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition: cjkCaptions,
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
