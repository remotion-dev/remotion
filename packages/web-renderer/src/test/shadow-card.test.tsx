import {expect, test} from 'vitest';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {shadowCard} from './fixtures/shadow-card';
import {captureNativeReference, compareNativePixels} from './native-reference';

test.for(
	Array.from({length: shadowCard.durationInFrames}, (_, frame) => frame),
)(
	'matches Chromium when fading a card with inset and outer shadows at frame %i',
	async (frame, t) => {
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		const reference = await captureNativeReference(shadowCard, frame, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition: shadowCard,
				frame,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);
