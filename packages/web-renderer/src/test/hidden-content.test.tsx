import {expect, test} from 'vitest';
import {renderFramesOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {expectExactPixels} from './expect-native-pixels';
import {hiddenContent} from './fixtures/hidden-content';
import {testImage} from './utils';

test('content-visibility hides text and positioned layers while keeping the host and boxless siblings', async () => {
	const frames = await renderFramesOnWeb({
		composition: hiddenContent,
		frames: [0, 1, 2],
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
	await expectExactPixels(
		hiddenContent,
		flat,
		await frames[2].blob({format: 'png'}),
	);
});
