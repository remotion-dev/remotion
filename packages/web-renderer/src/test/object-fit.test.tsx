import {Internals} from 'remotion';
import {expect, test} from 'vitest';
import {calculateObjectFit} from '../drawing/calculate-object-fit';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {objectFit} from './fixtures/object-fit';
import {objectPosition} from './fixtures/object-position';
import {testImage} from './utils';

test('should render object-fit values correctly', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: objectFit,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({blob, testId: 'object-fit'});
});

// KINO-7764: non-centered positioning must survive source cropping.
test('should render object-position values correctly', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: objectPosition,
			frame: 0,
			inputProps: {},
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	await testImage({
		blob,
		testId: 'object-position',
		threshold: 0,
		allowedMismatchedPixelRatio: 0,
	});
});

test('CSS zoom fits the decoded frame before cropping the capped video bitmap', () => {
	const canvas = document.createElement('canvas');
	canvas.width = 64;
	canvas.height = 36;
	Internals.videoCanvasFrameSizes.set(canvas, {width: 128, height: 72});
	const fit = calculateObjectFit({
		objectFit: 'none',
		objectPosition: '50% 50%',
		zoom: 2,
		containerSize: {left: 0, top: 0, width: 128, height: 72},
		visibleOverflow: null,
		intrinsicSize: canvas,
		snapOrigin: null,
		contentOffset: null,
		quantizePosition: null,
	});
	expect(fit).toMatchObject({
		sourceX: 16,
		sourceY: 9,
		sourceWidth: 32,
		sourceHeight: 18,
		destX: 0,
		destY: 0,
		destWidth: 128,
		destHeight: 72,
	});
});
