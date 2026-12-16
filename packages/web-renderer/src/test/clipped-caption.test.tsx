import {expect, test} from 'vitest';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {clippedCaption} from './fixtures/text/clipped-caption';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('keeps text masks and their backgrounds aligned at fractional positions', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	for (let frame = 0; frame < clippedCaption.durationInFrames; frame++) {
		const reference = await captureNativeReference(clippedCaption, frame, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition: clippedCaption,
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
