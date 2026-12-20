import {test, expect} from 'vitest';
import {page} from 'vitest/browser';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {paragraphs} from './fixtures/text/paragraphs';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('paints wrapped paragraphs at the browser’s glyph positions', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	await page.viewport(paragraphs.width, paragraphs.height);
	const reference = await captureNativeReference(paragraphs, 0, {
		omitBackground: true,
	});
	const actual = await (
		await renderStillOnWeb({
			composition: paragraphs,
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
