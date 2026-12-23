import {expect, test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectNativePixels} from './expect-native-pixels';
import {rotatedPanel} from './fixtures/rotated-panel';
import {compareNativePixels} from './native-reference';

test.runIf(server.browser === 'chromium')(
	'rotates a border and its child around the same layout origin',
	async () => {
		await expectNativePixels({
			cases: [0, 3, 4, 5].map((frame) => ({composition: rotatedPanel, frame})),
			columns: 2,
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'preserves the translated border when only layout coordinates snap',
	async () => {
		// Software Chromium antialiases a translated border differently even
		// at integer layout positions. Compare the two layouts on the same path.
		const render = async (frame: number) =>
			(
				await renderStillOnWeb({
					composition: rotatedPanel,
					frame,
					inputProps: {},
					licenseKey: 'free-license',
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		expect(
			(await compareNativePixels(await render(1), await render(2)))
				.mismatchedPixels,
		).toBe(0);
		expect(
			(await compareNativePixels(await render(6), await render(7)))
				.mismatchedPixels,
		).toBe(0);
		expect(
			(await compareNativePixels(await render(8), await render(9)))
				.mismatchedPixels,
		).toBe(0);
	},
);
