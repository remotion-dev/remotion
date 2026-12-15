import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {
	relativeViewport,
	viewportOpacity,
	referencedShape,
	stylesheetVisibility,
	hiddenOpacityGroup,
	instanceVisibility,
	collapsedRow,
	inheritedBackground,
	templateVisibility,
	symbolVisibility,
} from './fixtures/stylesheet-visibility';
import {captureNativeReference, compareNativePixels} from './native-reference';

test.for([
	relativeViewport,
	viewportOpacity,
	referencedShape,
	stylesheetVisibility,
	hiddenOpacityGroup,
	instanceVisibility,
	collapsedRow,
	inheritedBackground,
	templateVisibility,
	symbolVisibility,
])('respects CSS visibility in $id', async (composition) => {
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
});
