import {test} from 'vitest';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {repeatingGradients} from './fixtures/repeating-gradients';

// Capture each frame at export size. WebKit can dither identical CSS tiles
// differently across a tall screenshot.
test.each([0, 1, 2])(
	'paints repeating linear, radial and conic backgrounds at frame %i',
	async (frame) => {
		await expectNativePixels({
			composition: repeatingGradients,
			frame,
			scale: 1,
		});
	},
);
