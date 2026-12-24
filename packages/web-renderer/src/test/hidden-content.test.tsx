import {expect, test} from 'vitest';
import {renderFramesOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {expectExactPixels} from './expect-native-pixels';
import {hiddenContent} from './fixtures/hidden-content';
import {testImage} from './utils';

test('content-visibility hides text and positioned layers while keeping the host and boxless siblings', async () => {
	const frames = await renderFramesOnWeb({
		composition: hiddenContent,
		frames: Array.from(
			{length: hiddenContent.durationInFrames},
			(_, frame) => frame,
		),
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const visible = (await frames[0].canvas()).getContext('2d')!;
	expect(Array.from(visible.getImageData(100, 96, 1, 1).data)).toEqual([
		255, 202, 35, 255,
	]);
	const flat = await frames[1].blob({format: 'png'});
	await testImage({
		blob: flat,
		testId: 'hidden-content',
		threshold: 0,
		allowedMismatchedPixelRatio: 0,
	});
	const media = (await frames[3].canvas()).getContext('2d')!;
	expect(Array.from(media.getImageData(120, 90, 1, 1).data)).toEqual([
		255, 0, 0, 255,
	]);
	expect(Array.from(media.getImageData(200, 90, 1, 1).data)).toEqual([
		0, 0, 255, 255,
	]);
	// All hidden variants should paint only the same host and sibling.
	for (const frame of [2, 4, 5, 6, 7]) {
		await expectExactPixels(
			hiddenContent,
			flat,
			await frames[frame].blob({format: 'png'}),
		);
	}

	// Non-atomic inline boxes paint the same with either value.
	await expectExactPixels(
		hiddenContent,
		await frames[8].blob({format: 'png'}),
		await frames[9].blob({format: 'png'}),
	);
});
