import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {
	solidOpacity,
	opacityGroup,
	clippedFill,
	outlinedFill,
} from './fixtures/solid-opacity';
import {captureNativeReference, compareNativePixels} from './native-reference';

test.for([opacityGroup, solidOpacity, clippedFill, outlinedFill])(
	'matches native opacity for $id',
	async (composition, t) => {
		// The fractional alpha grid depends on Chromium's canvas rounding.
		if (
			composition === solidOpacity &&
			t.task.file.projectName !== 'chromium'
		) {
			t.skip();
			return;
		}

		for (let frame = 0; frame < composition.durationInFrames; frame++) {
			const reference = await captureNativeReference(composition, frame, {
				omitBackground: false,
			});
			const actual = await (
				await renderStillOnWeb({
					composition,
					frame,
					inputProps: {},
					licenseKey: 'free-license',
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
			expect(
				(await compareNativePixels(reference, actual)).mismatchedPixels,
			).toBe(0);
		}
	},
);
