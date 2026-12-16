import {expect, test} from 'vitest';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {transformedCaption} from './fixtures/text/transformed-caption';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('scaled and rotated captions keep their native glyph positions', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	for (let frame = 0; frame < transformedCaption.durationInFrames; frame++) {
		const reference = await captureNativeReference(transformedCaption, frame, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition: transformedCaption,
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
