import {expect, test} from 'vitest';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {roundedFills} from './fixtures/rounded-fills';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('matches native rounded background edges', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	for (let frame = 0; frame < roundedFills.durationInFrames; frame++) {
		const reference = await captureNativeReference(roundedFills, frame, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition: roundedFills,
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
