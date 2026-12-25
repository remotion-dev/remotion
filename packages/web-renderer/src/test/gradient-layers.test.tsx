import {test, expect, vi} from 'vitest';
import '../symbol-dispose';
import {renderFramesOnWeb} from '../render-still-on-web';
import {expectNativePixels} from './expect-native-pixels';
import {gradientLayers} from './fixtures/gradient-layers';
import {compareNativePixels, captureNativeReference} from './native-reference';

// Keep smooth gradients at the viewport origin. Software Chromium
// samples the same sweep differently when translated into a grid.
test.each([0, 1])('paints smooth gradients at frame %i', async (frame) => {
	await expectNativePixels({composition: gradientLayers, frame, scale: 1});
});

test('paints rotated and fractional conic gradients and slices wrapped URL layers', async () => {
	await expectNativePixels({
		cases: [2, 3].map((frame) => ({composition: gradientLayers, frame})),
		columns: 2,
	});
});

test('decodes each static gradient layer only once across frames', async () => {
	const {decode} = HTMLImageElement.prototype;
	const images: string[] = [];
	const spy = vi
		.spyOn(HTMLImageElement.prototype, 'decode')
		.mockImplementation(function (this: HTMLImageElement) {
			if (
				this.src.startsWith('data:image/svg+xml,') &&
				this.src.includes('-gradient')
			)
				images.push(this.src);
			return decode.call(this);
		});
	try {
		const batch = await renderFramesOnWeb({
			composition: gradientLayers,
			frames: [4, 5, 6],
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		// Four layers on the first frame, no changes on the second,
		// and only the moving conic overlay on the third.
		expect(new Set(images).size).toBe(5);
		expect(images).toHaveLength(5);
		const [first, repeat, moved] = await Promise.all(
			batch.map((entry) => entry.blob({format: 'png'})),
		);
		const native = (frame: number) =>
			captureNativeReference(gradientLayers, frame, {omitBackground: false});
		expect(
			(await compareNativePixels(await native(4), first)).mismatchedPixels,
		).toBe(0);
		expect((await compareNativePixels(first, repeat)).mismatchedPixels).toBe(0);
		expect(
			(await compareNativePixels(await native(6), moved)).mismatchedPixels,
		).toBe(0);
	} finally {
		spy.mockRestore();
	}
});

test.each([
	{scale: 0.5, frame: 7},
	{scale: 2, frame: 9},
	{scale: 2, frame: 11},
	{scale: 2, frame: 13},
])(
	'preserves hard conic stops at scale $scale (frame $frame)',
	async ({scale, frame}) => {
		const [gradient, control] = await renderFramesOnWeb({
			composition: gradientLayers,
			scale,
			frames: [frame, frame + 1],
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		expect(
			(
				await compareNativePixels(
					await gradient.blob({format: 'png'}),
					await control.blob({format: 'png'}),
				)
			).mismatchedPixels,
		).toBe(0);
	},
);

test('clips the conic fill at the same edges as an overflow viewport', async () => {
	const [inset, viewport] = await renderFramesOnWeb({
		composition: gradientLayers,
		frames: [15, 16],
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	expect(
		(
			await compareNativePixels(
				await inset.blob({format: 'png'}),
				await viewport.blob({format: 'png'}),
			)
		).mismatchedPixels,
	).toBe(0);
});

test('positions the clipped child relative to the inside of a gradient border', async () => {
	const [nested, sibling] = await renderFramesOnWeb({
		composition: gradientLayers,
		frames: [17, 18],
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const diff = await compareNativePixels(
		await sibling.blob({format: 'png'}),
		await nested.blob({format: 'png'}),
	);
	expect(diff.mismatchedPixels, diff.evidence ?? undefined).toBe(0);
});

test.each([19, 20, 21])(
	'keeps the raster tile under a repeating gradient at frame %i',
	async (frame) => {
		const [stacked, separate] = await renderFramesOnWeb({
			composition: gradientLayers,
			frames: [frame, frame + 3],
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const diff = await compareNativePixels(
			await separate.blob({format: 'png'}),
			await stacked.blob({format: 'png'}),
		);
		expect(diff.mismatchedPixels, diff.evidence ?? undefined).toBe(0);
	},
);

test.each([0.5, 1.5])(
	'repeats stripes at a fractional raster width at scale %s',
	async (scale) => {
		const [repeat, explicit] = await renderFramesOnWeb({
			composition: gradientLayers,
			frames: [25, 26],
			scale,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const diff = await compareNativePixels(
			await explicit.blob({format: 'png'}),
			await repeat.blob({format: 'png'}),
		);
		expect(diff.mismatchedPixels, diff.evidence ?? undefined).toBe(0);
	},
);

test.each([27, 29])(
	'paints gradient backgrounds behind canvas content at frame %i',
	async (frame) => {
		const [canvas, parent] = await renderFramesOnWeb({
			composition: gradientLayers,
			frames: [frame, frame + 1],
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const diff = await compareNativePixels(
			await parent.blob({format: 'png'}),
			await canvas.blob({format: 'png'}),
		);
		expect(diff.mismatchedPixels, diff.evidence ?? undefined).toBe(0);
	},
);

test('paints stripes beneath an outlined canvas inside its border', async () => {
	const [actual] = await renderFramesOnWeb({
		composition: gradientLayers,
		frames: [31],
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const reference = new OffscreenCanvas(320, 180);
	const ctx = reference.getContext('2d')!;
	// Rasterize the ordinary box in this browser so WebKit applies the
	// same gradient dithering. Draw the canvas bitmap separately.
	const image = new Image();
	image.src =
		'data:image/svg+xml;charset=utf-8,' +
		encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="304" height="164">
		<foreignObject width="304" height="164">
			<div xmlns="http://www.w3.org/1999/xhtml" style="width:288px;height:148px;border:8px solid green;background:repeating-linear-gradient(90deg, black 0px 24px, blue 24px 48px)"></div>
		</foreignObject>
	</svg>`);
	await image.decode();
	ctx.fillStyle = 'white';
	ctx.fillRect(0, 0, 320, 180);
	ctx.fillStyle = 'red';
	ctx.fillRect(4, 4, 312, 172);
	ctx.drawImage(image, 8, 8);
	ctx.fillRect(136, 76, 80, 60);
	const diff = await compareNativePixels(
		await reference.convertToBlob(),
		await actual.blob({format: 'png'}),
	);
	expect(diff.mismatchedPixels, diff.evidence ?? undefined).toBe(0);
});
