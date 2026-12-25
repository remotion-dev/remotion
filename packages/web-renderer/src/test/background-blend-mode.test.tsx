import {expect, test} from 'vitest';
import {page, server} from 'vitest/browser';
import {renderFramesOnWeb, renderStillOnWeb} from '../render-still-on-web';
import {expectNativePixels} from './expect-native-pixels';
import '../symbol-dispose';
import {backgroundBlendMode} from './fixtures/background-blend-mode';
import {
	blendedBackgrounds,
	gradientTitle,
} from './fixtures/blended-backgrounds';
import {compareNativePixels} from './native-reference';
import {testImage} from './utils';

test.skipIf(!navigator.userAgent.includes('Chrome'))(
	'blends backgrounds without blending descendants or the backdrop',
	async () => {
		await page.viewport(backgroundBlendMode.width, backgroundBlendMode.height);
		const still = await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: backgroundBlendMode,
			frame: 1,
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		await testImage({
			blob: await still.blob({format: 'png'}),
			testId: 'background-blend-mode',
		});
	},
);

test('blends gradients with raster images and cycles modes past disabled layers', async () => {
	await expectNativePixels({
		composition: blendedBackgrounds,
		frame: 0,
		scale: 1,
	});
});

test('keeps both halves of a conic gradient visible inside the heading', async () => {
	const still = await renderStillOnWeb({
		composition: gradientTitle,
		frame: 0,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const bitmap = await createImageBitmap(await still.blob({format: 'png'}));
	try {
		const {width, height} = bitmap;
		const ctx = new OffscreenCanvas(width, height).getContext('2d')!;
		ctx.drawImage(bitmap, 0, 0);
		const {data} = ctx.getImageData(0, 0, width, height);
		let cyan = false;
		let red = false;
		for (let i = 0; i < data.length; i += 4) {
			if ((i / 4) % width < width / 2) {
				cyan ||= data[i] === 0 && data[i + 1] === 255 && data[i + 2] === 255;
			} else {
				red ||= data[i] === 255 && data[i + 1] === 0 && data[i + 2] === 0;
			}
		}

		expect(cyan && red).toBe(true);
		expect([...data.slice(0, 4)]).toEqual([0, 0, 0, 255]);
	} finally {
		bitmap.close();
	}
});

// WebKit rounds the glyph mask differently from the browser screenshot.
test.runIf(server.browser !== 'webkit')(
	'clips the conic gradient to the heading glyphs',
	async () => {
		await expectNativePixels({composition: gradientTitle, frame: 0, scale: 1});
	},
);

test('blends each repeat with the underlying image', async () => {
	const [repeating, explicit] = await renderFramesOnWeb({
		composition: blendedBackgrounds,
		frames: [1, 2],
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const diff = await compareNativePixels(
		await explicit.blob({format: 'png'}),
		await repeating.blob({format: 'png'}),
	);
	expect(diff.mismatchedPixels, diff.evidence ?? undefined).toBe(0);
});

test('keeps the inset outline above in-flow decorations on blended gradients', async () => {
	const [decorated, separate] = await renderFramesOnWeb({
		composition: blendedBackgrounds,
		frames: [3, 4],
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const diff = await compareNativePixels(
		await separate.blob({format: 'png'}),
		await decorated.blob({format: 'png'}),
	);
	expect(diff.mismatchedPixels, diff.evidence ?? undefined).toBe(0);
});
