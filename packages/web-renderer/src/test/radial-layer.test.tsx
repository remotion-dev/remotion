import {test} from 'vitest';
import '../symbol-dispose';
import {server} from 'vitest/browser';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectExactPixels, expectNativePixels} from './expect-native-pixels';
import {radialDetail, radialLayer} from './fixtures/radial-layer';

test('tiles a radial gradient over a PNG on both div and section', async () => {
	await expectNativePixels({composition: radialLayer, frame: 5, scale: 1});
});

test('preserves detail on both sides of oversized radial tiles and ignores extra origins', async () => {
	// Both sizes put the same circles at (40,40) and (10,10).
	// Some browsers downsample very large CSS backgrounds themselves.
	const render = async (frame: number) =>
		(
			await renderStillOnWeb({
				composition: radialDetail,
				frame,
				inputProps: {},
				allowHtmlInCanvas: false,
				licenseKey: 'free-license',
			})
		).blob({format: 'png'});
	const control = await render(0);
	await expectExactPixels(radialDetail, control, await render(1));
});
// WebKit CSS and canvas gradients differ by one channel value here.
test.runIf(server.browser !== 'webkit')(
	'matches native radial tiles larger than the output canvas',
	async () => {
		await expectNativePixels({composition: radialDetail, frame: 0, scale: 1});
	},
);
