import {expect, test} from 'vitest';
import {page} from 'vitest/browser';
import {renderFramesOnWeb, renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {
	cropGridCell,
	expectNativePixelsWithRounding,
} from './expect-native-pixels';
import {opacityNested} from './fixtures/opacity-nested';
import {opacitySimple} from './fixtures/opacity-simple';
import {opacityZero} from './fixtures/opacity-zero';
import {rotatedCaption} from './fixtures/rotated-caption';
import {svgRootOpacity} from './fixtures/svg-root-opacity';
import {threeDTransformOpacity} from './fixtures/three-d-transform-opacity';
import {renderOpaquePixels, testImage} from './utils';

const nestedChannel = Math.round(255 * (1 - 0.5 * 0.6));

test.each([
	{composition: opacitySimple, rgb: [255, 128, 128]},
	{composition: opacityNested, rgb: [nestedChannel, nestedChannel, 255]},
	{composition: opacityZero, rgb: [255, 255, 255]},
])('composites $composition.id on white', async ({composition, rgb}) => {
	const {check} = await renderOpaquePixels(
		composition,
		0,
		composition === opacityZero ? 0 : 2,
	);
	check(49, 100, [255, 255, 255]);
	check(50, 100, rgb);
	check(100, 100, rgb);
	check(149, 100, rgb);
	check(150, 100, [255, 255, 255]);
});

test('should apply opacity with 3D transform (rotateX)', async () => {
	await page.viewport(200, 200);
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
test('applies SVG root opacity once across both frames', async () => {
	await page.viewport(1280, 720);
	const results = await renderFramesOnWeb({
		composition: svgRootOpacity,
		frames: [0, 1],
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});

	for (const [frame, result] of results.entries()) {
		const context = (await result.canvas()).getContext('2d')!;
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
			Array.from(context.getImageData(40 + index * 90, 40, 1, 1).data),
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
	await expectNativePixelsWithRounding({
		maxRgbDelta: 1,
		columns: 5,
		cases: Array.from(
			{length: rotatedCaption.durationInFrames},
			(_, frame) => ({composition: captionCell, frame}),
		),
	});
});
