import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {
	wrappedOpacity,
	groupedOpacity,
	solidOpacity,
	opacityGroup,
	clippedFill,
	outlinedFill,
	translatedOpacity,
	mixedOpacity,
} from './fixtures/solid-opacity';
import {captureNativeReference, compareNativePixels} from './native-reference';

test.for([
	wrappedOpacity,
	groupedOpacity,
	opacityGroup,
	solidOpacity,
	clippedFill,
	outlinedFill,
	translatedOpacity,
	mixedOpacity,
])('matches native opacity for $id', async (composition, t) => {
	if (composition === groupedOpacity && t.task.file.projectName === 'firefox') {
		t.skip();
		return;
	}

	// Chromium distinguishes fractional transforms from snapped layout offsets.
	if (
		(composition === translatedOpacity || composition === wrappedOpacity) &&
		t.task.file.projectName !== 'chromium'
	) {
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
