import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {
	wrappedOpacity,
	groupedOpacity,
	solidOpacity,
	opacityGroup,
	clippedFill,
	outlinedFill,
	translatedOpacity,
	mixedOpacity,
} from './fixtures/solid-opacity';
import {captureNativeReference, compareNativePixels} from './native-reference';

const compositions = [
	wrappedOpacity,
	groupedOpacity,
	opacityGroup,
	solidOpacity,
	clippedFill,
	outlinedFill,
	translatedOpacity,
	mixedOpacity,
];
// Each frame runs a browser capture and an export. Keep their timeout and
// failure diagnostics independent even on a busy runner.
test.for(
	compositions.flatMap((composition) =>
		Array.from({length: composition.durationInFrames}, (_, frame) => ({
			composition,
			frame,
			id: composition.id,
		})),
	),
)(
	'matches native opacity for $id frame $frame',
	async ({composition, frame}, t) => {
		if (
			composition === groupedOpacity &&
			t.task.file.projectName === 'firefox'
		) {
			t.skip();
			return;
		}

		// Chromium distinguishes fractional transforms from snapped layout offsets.
		if (
			(composition === translatedOpacity || composition === wrappedOpacity) &&
			t.task.file.projectName !== 'chromium'
		) {
			t.skip();
			return;
		}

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
	},
);
