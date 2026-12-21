import {test, expect} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {svgLayoutOffset} from './fixtures/svg-layout-offset';
import {countNativePixels} from './native-reference';

test.runIf(server.browser === 'chromium')(
	'aligns inline SVG viewports before transforming their parents',
	async () => {
		const blob = await (
			await renderStillOnWeb({
				composition: svgLayoutOffset,
				frame: 2,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		// Native Chrome at frame 2. Compare decoded pixels, including antialiased edges.
		const reference = await (
			await fetch(new URL('./fixtures/svg-layout-offset.png', import.meta.url))
		).blob();
		expect((await countNativePixels(reference, blob)).mismatchedPixels).toBe(0);
	},
);
