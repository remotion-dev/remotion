import {expect, test} from 'vitest';
import {drawDomElement} from '../drawing/draw-dom-element';
import {makeInternalState} from '../internal-state';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {imageDownscale, makeImage} from './fixtures/image-downscale';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('matches native downscaled raster images', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	for (let frame = 0; frame < imageDownscale.durationInFrames; frame++) {
		const reference = await captureNativeReference(imageDownscale, frame, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition: imageDownscale,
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

test('restores the sampling quality after drawing a downscaled image', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const image = new Image();
	image.src = makeImage();
	await image.decode();
	document.body.append(image);
	t.onTestFinished(() => image.remove());
	const contextToDraw = new OffscreenCanvas(128, 80).getContext('2d');
	if (!contextToDraw) throw new Error('Missing 2D context');
	const draw = drawDomElement(image, makeInternalState().visibility);
	for (const quality of ['low', 'high'] as const) {
		contextToDraw.imageSmoothingQuality = quality;
		await draw({
			contextToDraw,
			dimensions: new DOMRect(0, 0, 128, 80),
			computedStyle: getComputedStyle(image),
		});
		expect(contextToDraw.imageSmoothingQuality).toBe(quality);
	}
});
