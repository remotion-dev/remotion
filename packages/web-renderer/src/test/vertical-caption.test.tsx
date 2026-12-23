import {test} from 'vitest';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {
	verticalCaption,
	compactVerticalCaption,
	verticalTextFontReady,
} from './fixtures/vertical-caption';

// Eight panels per frame cover the writing modes in both directions.
// Exercise shaping, decoration, scrolling, 3D, font loading and rounded clips.
test.for([
	// Preserve the original second-row position of frame 14. Putting it
	// last changed two pixels in the Chromium comparison.
	{frames: [11, 14]},
	{frames: [0, 2, 5, 7, 8]},
	{frames: [15, 16]},
	{frames: [17, 18]},
])(
	'vertical captions match browser shaping and placement at frames $frames',
	async ({frames}, t) => {
		if (
			t.task.file.projectName !== (frames[0] >= 15 ? 'firefox' : 'chromium')
		) {
			t.skip();
			return;
		}

		await verticalTextFontReady;

		await expectNativePixels({
			columns: 1,
			cases: frames.map((frame) => ({
				composition: frames[0] === 0 ? compactVerticalCaption : verticalCaption,
				frame,
			})),
		});
	},
);
