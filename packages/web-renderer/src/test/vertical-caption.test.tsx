import {test} from 'vitest';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {
	verticalCaption,
	verticalTextFontReady,
} from './fixtures/vertical-caption';

// Eight panels per frame cover the writing modes in both directions.
// Exercise shaping, decoration, scrolling, 3D, font loading and rounded clips.
test.for([0, 2, 5, 7, 8, 11, 14, 15, 16, 17, 18])(
	'vertical captions match browser shaping and placement at frame %i',
	async (frame, t) => {
		if (t.task.file.projectName !== (frame >= 15 ? 'firefox' : 'chromium')) {
			t.skip();
			return;
		}

		await verticalTextFontReady;

		await expectNativePixels({composition: verticalCaption, frame, scale: 1});
	},
);
