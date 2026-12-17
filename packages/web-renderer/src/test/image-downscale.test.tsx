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

	// Revisit the first size after a cover crop of the same source.
	for (let index = 0; index <= imageDownscale.durationInFrames; index++) {
		const frame = index % imageDownscale.durationInFrames;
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
	using state = makeInternalState();
	const draw = drawDomElement(image, state);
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

test('a transparent replacement clears the previous crop', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const image = new Image();
	image.style.objectFit = 'cover';
	image.style.objectPosition = '100% 100%';
	document.body.append(image);
	t.onTestFinished(() => image.remove());
	const contextToDraw = new OffscreenCanvas(160, 120).getContext('2d');
	if (!contextToDraw) throw new Error('Missing 2D context');
	using state = makeInternalState();
	const draw = drawDomElement(image, state);
	let first: OffscreenCanvasRenderingContext2D | null = null;
	const blank = document.createElement('canvas');
	blank.width = 512;
	blank.height = 320;
	for (const [index, src] of [makeImage(), blank.toDataURL()].entries()) {
		image.src = src;
		await image.decode();
		contextToDraw.clearRect(0, 0, 160, 120);
		await draw({
			contextToDraw,
			dimensions: new DOMRect(0, 0, 160, 120),
			computedStyle: getComputedStyle(image),
		});
		if (index === 0) {
			first = state.imageCropBuffer.current;
			const {cached} = state.imageCropBuffer;
			expect(cached).toBeDefined();
			const repaint = () =>
				draw({
					contextToDraw,
					dimensions: new DOMRect(0, 0, 160, 120),
					computedStyle: getComputedStyle(image),
				});
			await repaint();
			expect(state.imageCropBuffer.cached).toBe(cached);
			const before = contextToDraw.getImageData(0, 0, 160, 120).data;
			image.style.objectPosition = '0% 0%';
			await repaint();
			expect(state.imageCropBuffer.cached?.left).toBe(0);
			expect(state.imageCropBuffer.cached).toBe(cached);
			const after = contextToDraw.getImageData(0, 0, 160, 120).data;
			expect(after.some((value, i) => value !== before[i])).toBe(true);
			image.dispatchEvent(new Event('load'));
			expect(state.imageCropBuffer.cached).toBeUndefined();
			await repaint();

			expect(first).not.toBeNull();
		} else {
			expect(state.imageCropBuffer.current).toBe(first);
		}

		expect(contextToDraw.getImageData(80, 60, 1, 1).data[3]).toBe(
			index === 0 ? 255 : 0,
		);
	}
});
