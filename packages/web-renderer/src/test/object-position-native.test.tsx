import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import {captureOpaqueCells} from './expect-native-pixels';
import {
	compactPadded,
	objectPositionMath,
	objectPositionPadded,
	portraitCanvasFit,
	layeredCanvasFit,
	halfPixelCanvasFit,
} from './fixtures/object-position';
import '../symbol-dispose';
import {replacedElementPixelated} from './fixtures/replaced-element-pixelated';
import {
	createReplacedSamplerSibling,
	createSvgSamplerInvariant,
} from './fixtures/replaced-element-sampler-controls';
import {compareNativePixels} from './native-reference';
import {testCompositions} from './utils';

test('renders calculated object positions and pixelated images', async () => {
	await testCompositions({
		scale: null,
		cases: [objectPositionMath, replacedElementPixelated].map(
			(composition) => ({composition, frame: 1}),
		),
		columns: 1,
		testId: 'object-position-math-and-pixelated',
	});
});

// KINO-7764: a pixelated replaced element must not change the next sibling sampler.
test('restores sampling before the next replaced element', async () => {
	const render = async (pixelated: boolean) =>
		(
			await renderStillOnWeb({
				composition: createReplacedSamplerSibling(pixelated),
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	const result = await compareNativePixels(
		await render(false),
		await render(true),
	);
	expect(result.mismatchedPixels).toBe(0);
});

// PR #13110: vector sources ignore this raster sampler, including scaled SVG crops.
test('keeps vector SVG painting independent of the raster sampler', async () => {
	const render = async (pixelated: boolean) =>
		(
			await renderStillOnWeb({
				composition: createSvgSamplerInvariant(pixelated),
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	const result = await compareNativePixels(
		await render(false),
		await render(true),
	);
	expect(result.mismatchedPixels).toBe(0);
});

for (const composition of [objectPositionPadded, portraitCanvasFit]) {
	test(`fits replaced elements into the content box (${composition.id})`, async (t) => {
		if (
			t.task.file.projectName !== 'chromium' &&
			!(
				composition === portraitCanvasFit &&
				t.task.file.projectName === 'firefox'
			)
		) {
			t.skip();
			return;
		}

		const groups =
			composition === objectPositionPadded
				? [
						{fixture: composition, frames: [0, 1]},
						{fixture: compactPadded, frames: [2, 3, 4, 5, 6, 7, 8]},
					]
				: [{fixture: composition, frames: [0, 1]}];
		for (const {fixture, frames} of groups) {
			const references = await captureOpaqueCells(
				frames.map((frame) => ({composition: fixture, frame})),
				1,
			);
			for (const [index, frame] of frames.entries()) {
				const reference = references[index];
				const actual = await (
					await renderStillOnWeb({
						composition: fixture,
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
		}
	});
}

test('keeps the canvas crop unchanged when a translucent layer starts between output pixels', async (t) => {
	// Chromium snaps fitted canvases even at fractional export scales.
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const render = async (frame: number) =>
		(
			await renderStillOnWeb({
				composition: layeredCanvasFit,
				frame,
				scale: 1.5,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	const reference = await render(1);
	const actual = await render(0);
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
});

// Regenerate in Chrome 159 with a 288×104 viewport and deviceScaleFactor
// set to the export scale. Capture half-pixel-canvas-fit at the indicated
// frame without a CSS transform, which would change the edges.
for (const [scale, url, frame = 0] of [
	[0.5, new URL('./fixtures/half-pixel-canvas-fit.png', import.meta.url)],
	[0.75, new URL('./fixtures/half-pixel-canvas-fit-0.75.png', import.meta.url)],
	[1.25, new URL('./fixtures/half-pixel-canvas-fit-1.25.png', import.meta.url)],
	[1.5, new URL('./fixtures/half-pixel-canvas-fit-15.png', import.meta.url)],
	// Translucent source pixels reveal overlapping draws at the edges and corners.
	[
		0.5,
		new URL('./fixtures/half-pixel-canvas-alpha-0.5.png', import.meta.url),
		1,
	],
	[
		1.5,
		new URL('./fixtures/half-pixel-canvas-alpha-1.5.png', import.meta.url),
		1,
	],
] as const) {
	test(`keeps canvas edges sharp at ${scale}x (frame ${frame})`, async (t) => {
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		const reference = await (await fetch(url)).blob();
		const actual = await (
			await renderStillOnWeb({
				composition: halfPixelCanvasFit,
				frame,
				scale,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	});
}

test.for([1.5, 2])(
	'aligns fractional padding before scaling the export by %ix',
	async (scale, t) => {
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		// At 0.5 CSS zoom the first two columns move by a quarter CSS pixel
		// either way. Both content edges still snap to the same pixels as frame 5.
		const render = async (frame: number) =>
			(
				await renderStillOnWeb({
					composition: objectPositionPadded,
					frame,
					scale,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		const reference = await render(5);
		for (const frame of [7, 8]) {
			expect(
				(await compareNativePixels(reference, await render(frame)))
					.mismatchedPixels,
			).toBe(0);
		}
	},
);
