import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {borderedShadow} from './fixtures/bordered-shadow';

test.runIf(server.browser === 'chromium').each([0, 2, 5, 11])(
	'paints solid borders with outer and inset shadows at frame %i',
	async (frame) => {
		await expectNativePixels({composition: borderedShadow, frame, scale: 1});
	},
);

test.runIf(server.browser === 'chromium').each([13, 16, 17, 18, 19])(
	'keeps the shadow and border aligned through a centered scale at frame %i',
	async (frame) => {
		await expectNativePixels({composition: borderedShadow, frame, scale: 1});
	},
);

test.runIf(server.browser === 'chromium').each([26, 29, 33])(
	'keeps a spread shadow aligned with a fractional card at frame %i',
	async (frame) => {
		await expectNativePixels({composition: borderedShadow, frame, scale: 1});
	},
);

test.runIf(server.browser === 'chromium')(
	'preserves individual translations when scaling a shadowed box',
	async () => {
		await expectNativePixels({
			columns: 2,
			cases: [36, 37].map((frame) => ({composition: borderedShadow, frame})),
		});
	},
);
