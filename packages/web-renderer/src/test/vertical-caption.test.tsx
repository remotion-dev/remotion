import {expect, test} from 'vitest';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {
	verticalCaption,
	verticalTextFontReady,
} from './fixtures/vertical-caption';
import {captureNativeReference, compareNativePixels} from './native-reference';

test.for(
	Array.from({length: verticalCaption.durationInFrames}, (_, frame) => frame),
)(
	'vertical captions match browser shaping and placement at frame %i',
	async (frame, t) => {
		if (t.task.file.projectName !== (frame >= 15 ? 'firefox' : 'chromium')) {
			t.skip();
			return;
		}

		await verticalTextFontReady;

		const reference = await captureNativeReference(verticalCaption, frame, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition: verticalCaption,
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
