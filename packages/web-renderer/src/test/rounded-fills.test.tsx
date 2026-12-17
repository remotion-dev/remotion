import {expect, test} from 'vitest';
import '../symbol-dispose';
import {renderFramesOnWeb, renderStillOnWeb} from '../render-still-on-web';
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

test('updates painted corners when only the shape changes in a batch', async (t) => {
	if (
		t.task.file.projectName !== 'chromium' ||
		!CSS.supports('corner-shape', 'bevel')
	) {
		t.skip();
		return;
	}

	const frames = [5, 6, 7];
	const batch = await renderFramesOnWeb({
		composition: roundedFills,
		frames,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	for (const [i, frame] of frames.entries()) {
		const reference = await captureNativeReference(roundedFills, frame, {
			omitBackground: false,
		});
		const actual = await batch[i].blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	}
});
