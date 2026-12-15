import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {roundedInsets} from './fixtures/rounded-insets';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('clips rounded insets and their descendants like native paint', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const reference = await captureNativeReference(roundedInsets, 0, {
		omitBackground: false,
	});
	const still = await renderStillOnWeb({
		composition: roundedInsets,
		frame: 0,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const actual = await still.blob({format: 'png'});
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
});
