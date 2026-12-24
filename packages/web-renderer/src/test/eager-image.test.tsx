import {expect, test} from 'vitest';
import {renderFramesOnWeb, renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {eagerImage, eagerSource} from './fixtures/eager-image';
import {compareNativePixels, countNativePixels} from './native-reference';

test('waits for the first eager image and its replacement', async () => {
	const id = crypto.randomUUID();
	const capture = () =>
		renderFramesOnWeb({
			composition: eagerImage,
			frames: [0, 1],
			inputProps: {id},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
	const cold = await capture();
	const images = await Promise.all(
		[0, 1].map(async (frame) => {
			const image = new Image();
			image.src = eagerSource(frame, id);
			await image.decode();
			return image;
		}),
	);
	const warm = await capture();
	for (const frame of [0, 1]) {
		const reference = await warm[frame].blob({format: 'png'});
		const actual = await cold[frame].blob({format: 'png'});
		const result = await compareNativePixels(reference, actual);
		expect(result.mismatchedPixels, result.evidence ?? undefined).toBe(0);
		expect(images[frame].naturalWidth).toBeGreaterThan(0);
	}

	expect(
		(
			await countNativePixels(
				await cold[0].blob({format: 'png'}),
				await cold[1].blob({format: 'png'}),
			)
		).mismatchedPixels,
	).toBeGreaterThan(0);
});

test('aborting a pending eager image releases the still queue', async () => {
	const controller = new AbortController();
	const options = {
		composition: eagerImage,
		frame: 0,
		inputProps: {id: crypto.randomUUID()},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	} as const;
	const result = renderStillOnWeb({...options, signal: controller.signal});
	const timer = setTimeout(() => controller.abort(), 60);
	try {
		await expect(result).rejects.toThrow('cancelled');
	} finally {
		clearTimeout(timer);
	}

	await renderStillOnWeb(options);
});
