import {expect, test} from 'vitest';
import {getRepeatingGradient} from '../drawing/repeating-gradient';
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

test('the repeating background keeps its scaled image dimensions', async (t) => {
	const element = document.createElement('div');
	element.style.backgroundImage =
		'repeating-linear-gradient(red 0 2px,blue 2px 4px)';
	document.body.appendChild(element);
	t.onTestFinished(() => element.remove());
	const image = await getRepeatingGradient({
		element,
		style: getComputedStyle(element),
		rect: new DOMRect(0, 0, 120, 50),
		backgroundColor: 'transparent',
		scale: 2,
	});
	expect([image?.naturalWidth, image?.naturalHeight]).toEqual([240, 100]);
});
