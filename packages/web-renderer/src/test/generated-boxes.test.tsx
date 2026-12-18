import {expect, test} from 'vitest';
import {renderFramesOnWeb} from '../index';
import '../symbol-dispose';
import {generatedBoxes} from './fixtures/generated-boxes';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('renders empty before and after boxes in the DOM composer', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const frames = Array.from(
		{length: generatedBoxes.durationInFrames},
		(_, i) => i,
	);
	const results = await renderFramesOnWeb({
		composition: generatedBoxes,
		frames,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	for (const [index, frame] of frames.entries()) {
		const reference = await captureNativeReference(generatedBoxes, frame, {
			omitBackground: false,
		});
		const actual = await results[index].blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
			`frame ${frame}`,
		).toBe(0);
	}
});
