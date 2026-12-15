import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {
	visibilityCascade,
	trailingVisibility,
	variablePriority,
	namespaceVisibility,
	visibilityDependencies,
	visibilitySnapshot,
	nestedVisibility,
	scopedChild,
	opaqueStylesheet,
	mediaSelector,
	mediaVisibility,
	scopedVisibility,
	queriedVisibility,
	liveVisibility,
	winningVisibility,
	viewportSelectors,
	importedVisibility,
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
	visibilityCascade,
	trailingVisibility,
	variablePriority,
	namespaceVisibility,
	visibilityDependencies,
	visibilitySnapshot,
	nestedVisibility,
	scopedChild,
	opaqueStylesheet,
	mediaSelector,
	mediaVisibility,
	scopedVisibility,
	queriedVisibility,
	liveVisibility,
	winningVisibility,
	viewportSelectors,
	importedVisibility,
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
])('respects CSS visibility in $id', async (composition, t) => {
	if (composition === opaqueStylesheet) {
		const sheet = document.createElement('style');
		sheet.textContent =
			'.opaque-hidden{visibility:hidden} #opaque-show{visibility:visible}';
		document.head.appendChild(sheet);
		t.onTestFinished(() => sheet.remove());
		// Keep browser styling active while simulating a cross-origin CSSOM read.
		Object.defineProperty(sheet.sheet!, 'cssRules', {
			get() {
				throw new DOMException('Cannot read stylesheet', 'SecurityError');
			},
		});
	}

	if (composition === importedVisibility) {
		const sheet = document.createElement('style');
		const url = URL.createObjectURL(
			new Blob(['#import-on {visibility:visible}'], {type: 'text/css'}),
		);
		const inactive = URL.createObjectURL(
			new Blob(['#import-off {visibility:visible}'], {type: 'text/css'}),
		);
		t.onTestFinished(() => {
			sheet.remove();
			URL.revokeObjectURL(url);
			URL.revokeObjectURL(inactive);
		});
		await new Promise<void>((resolve, reject) => {
			sheet.onload = () => resolve();
			sheet.onerror = () =>
				reject(new Error('Could not load visibility stylesheet'));
			sheet.textContent = `@import url("${url}"); @import url("${inactive}") not all;`;
			document.head.appendChild(sheet);
		});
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
});
