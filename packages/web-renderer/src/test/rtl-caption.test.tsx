import {test, expect} from 'vitest';
import {page} from 'vitest/browser';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {rtlPunctuation} from './fixtures/text/text';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('mirrors brackets according to the text run inside mixed-direction captions', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	await page.viewport(rtlPunctuation.width, rtlPunctuation.height);
	const reference = await captureNativeReference(rtlPunctuation, 0, {
		omitBackground: false,
	});
	const actual = await (
		await renderStillOnWeb({
			composition: rtlPunctuation,
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
});
