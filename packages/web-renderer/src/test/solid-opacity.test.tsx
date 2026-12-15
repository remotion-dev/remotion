import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {
	solidOpacity,
	opacityGroup,
	clippedFill,
	outlinedFill,
	translatedOpacity,
} from './fixtures/solid-opacity';
import {captureNativeReference, compareNativePixels} from './native-reference';

test.for([
	opacityGroup,
	solidOpacity,
	clippedFill,
	outlinedFill,
	translatedOpacity,
])('matches native opacity for $id', async (composition, t) => {
	// Chromium distinguishes fractional transforms from snapped layout offsets.
	if (
		composition === translatedOpacity &&
		t.task.file.projectName !== 'chromium'
	) {
		t.skip();
		return;
	}

	// WebKit's canvas rounding still differs from its native CSS fills.
	if (composition === solidOpacity && t.task.file.projectName === 'webkit') {
		t.skip();
		return;
	}

	for (let frame = 0; frame < composition.durationInFrames; frame++) {
		const reference = await captureNativeReference(composition, frame, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition,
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
