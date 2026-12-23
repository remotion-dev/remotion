import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {repeatingGradients} from './fixtures/repeating-gradients';

// Capture each frame at export size. WebKit can dither identical CSS tiles
// differently across a tall screenshot.
// Frame 3 exercises WebKit’s translucent tile compositing.
const frames = server.browser === 'webkit' ? [0, 1, 2, 3] : [0, 1, 2];
test.each(frames)(
	'paints repeating linear, radial and conic backgrounds at frame %i',
	async (frame) => {
		await expectNativePixels({
			composition: repeatingGradients,
			frame,
			scale: 1,
		});
	},
);
