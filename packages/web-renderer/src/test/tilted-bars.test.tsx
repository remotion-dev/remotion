import {test} from 'vitest';
import {server} from 'vitest/browser';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {expectExactPixels, expectNativePixels} from './expect-native-pixels';
import {tiltedBars} from './fixtures/tilted-bars';

const render = async (frame: number) =>
	(
		await renderStillOnWeb({
			composition: tiltedBars,
			frame,
			inputProps: {},
			allowHtmlInCanvas: false,
			licenseKey: 'free-license',
		})
	).blob({format: 'png'});

// Firefox and WebKit can paint the fractional and snapped layouts differently.
test.runIf(server.browser === 'chromium').each([1, 6])(
	'projects fractional flex items like their pixel-aligned equivalents at frame %i',
	async (frame) => {
		await expectExactPixels(
			tiltedBars,
			await render(frame + 8),
			await render(frame),
		);
	},
);

test.runIf(server.browser === 'chromium' && !hasHardImageEdges()).each([0, 7])(
	'matches native rounded bars on a tilted layer at frame %i',
	async (frame) => {
		await expectNativePixels({composition: tiltedBars, frame, scale: 1});
	},
);
