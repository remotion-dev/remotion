import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {repeatingGradients} from './fixtures/repeating-gradients';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('renders repeating gradients and spaced layers in the DOM composer', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	for (let frame = 0; frame < repeatingGradients.durationInFrames; frame++) {
		const reference = await captureNativeReference(repeatingGradients, frame, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition: repeatingGradients,
				frame,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
			`frame ${frame}`,
		).toBe(0);
	}
});
