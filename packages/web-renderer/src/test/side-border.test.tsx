import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {sideBorder} from './fixtures/side-border';

test('paints individual square borders', async () => {
	await expectNativePixels({composition: sideBorder, frame: 8, scale: 1});
});

// Firefox differs by one channel value at antialiased corners.
test.runIf(server.browser !== 'firefox').each([0, 2])(
	'keeps individual solid borders on the moving box edges %i',
	async (frame) => {
		await expectNativePixels({composition: sideBorder, frame, scale: 1});
	},
);
