import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {repeatingGradients} from './fixtures/repeating-gradients';
import {captureNativeReference} from './native-reference';

test.runIf(server.browser !== 'webkit')(
	'paints repeating linear, radial and conic backgrounds',
	async () => {
		await expectNativePixels({
			columns: 1,
			cases: [0, 1, 2].map((frame) => ({
				composition: repeatingGradients,
				frame,
			})),
		});
	},
);

// Capture each WebKit frame at export size. WebKit can dither identical CSS tiles
// differently across a tall screenshot.
// In WebKit, frame 1 scales the gradients and outline together, and frame 3
// exercises translucent tile compositing.
test.runIf(server.browser === 'webkit').each([0, 1, 2, 3])(
	'paints repeating linear, radial and conic backgrounds at frame %i',
	async (frame) => {
		// On macOS 26 WebKit the first native screenshot differs from the
		// next three even without an export. Prime only the native painter.
		// The first export still has to match the next capture exactly.
		if (frame === 0) {
			await captureNativeReference(repeatingGradients, frame, {
				omitBackground: false,
			});
		}

		await expectNativePixels({
			composition: repeatingGradients,
			frame,
			scale: frame === 1 ? 2 : 1,
		});
	},
);
