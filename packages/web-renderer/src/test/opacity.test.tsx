import {expect, test} from 'vitest';
import {page} from 'vitest/browser';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {
	cropGridCell,
	expectNativePixels,
	makeNativeGrid,
} from './expect-native-pixels';
import {opacityNested} from './fixtures/opacity-nested';
import {opacitySimple} from './fixtures/opacity-simple';
import {opacityZero} from './fixtures/opacity-zero';
import {rotatedCaption} from './fixtures/rotated-caption';
import {svgRootOpacity} from './fixtures/svg-root-opacity';
import {threeDTransformOpacity} from './fixtures/three-d-transform-opacity';
import {captureNativeReference, compareNativePixels} from './native-reference';
import {testImage} from './utils';

test('should apply simple opacity', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: opacitySimple,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({blob, testId: 'opacity-simple', threshold: 0.02});
});

test('should apply nested opacity (multiply parent and child)', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: opacityNested,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({blob, testId: 'opacity-nested', threshold: 0.02});
});

test('should render with zero opacity (opacity: 0)', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: opacityZero,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({blob, testId: 'opacity-zero', threshold: 0.02});
});

test('should apply opacity with 3D transform (rotateX)', async () => {
	page.viewport(200, 200);
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: threeDTransformOpacity,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({blob, testId: 'three-d-transform-opacity', threshold: 0.02});
});

// KINO-7774: the SVG image and composer both applied the root's opacity.
test('applies SVG root opacity once across both frames', async (t) => {
	await page.viewport(1280, 720);
	const frames = [0, 1];
	const grid = makeNativeGrid(
		{
			columns: 1,
			cases: frames.map((frame) => ({composition: svgRootOpacity, frame})),
		},
		'transparent',
	);
	const actual = await (
		await renderStillOnWeb({
			composition: grid,
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	const bitmap = await createImageBitmap(actual);
	const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
	const context = canvas.getContext('2d')!;
	try {
		context.drawImage(bitmap, 0, 0);
	} finally {
		bitmap.close();
	}

	if (t.task.file.projectName !== 'firefox') {
		const native = await captureNativeReference(grid, 0);
		const diff = await compareNativePixels(native, actual);
		expect(diff.mismatchedPixels, diff.evidence ?? undefined).toBe(0);
	}

	for (const frame of frames) {
		const expectedAlpha = [
			frame === 0 ? 128 : 64,
			128,
			64,
			64,
			0,
			128,
			128,
			255,
			128,
			64,
			32,
		];
		const pixels = expectedAlpha.map((_, index) =>
			Array.from(
				context.getImageData(
					40 + index * 90,
					frame * grid.cellHeight + 40,
					1,
					1,
				).data,
			),
		);
		expect(pixels).toEqual(
			expectedAlpha.map((alpha) =>
				alpha === 0 ? [0, 0, 0, 0] : [255, 0, 0, alpha],
			),
		);
	}
});

test('rotated captions and cover images keep sharp edges while fading', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const captionCell = cropGridCell(rotatedCaption, {
		left: 56,
		width: 168,
		height: 192,
	});
	await expectNativePixels({
		columns: 5,
		cases: Array.from(
			{length: rotatedCaption.durationInFrames},
			(_, frame) => ({composition: captionCell, frame}),
		),
	});
});
