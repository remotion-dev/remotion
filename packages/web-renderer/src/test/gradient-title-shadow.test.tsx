import {test} from 'vitest';
import '../symbol-dispose';
import {renderFramesOnWeb} from '../render-still-on-web';
import {expectExactPixels} from './expect-native-pixels';
import {gradientTitleShadow} from './fixtures/gradient-title-shadow';

test.each([0, 1])(
	'keeps shadows out of the gradient glyph mask at frame %i',
	async (frame) => {
		// Isolate the shadow from browser-specific text and blur rasterization.
		// CSS paints the clipped background first, then the shadow of the transparent text.
		const [combined, separate] = await renderFramesOnWeb({
			composition: gradientTitleShadow,
			frames: [frame, frame + 2],
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		await expectExactPixels(
			gradientTitleShadow,
			await separate.blob({format: 'png'}),
			await combined.blob({format: 'png'}),
		);
	},
);
