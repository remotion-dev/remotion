import {test} from 'vitest';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {
	verticalCaption,
	verticalTextFontReady,
} from './fixtures/vertical-caption';

// Eight panels per frame cover the writing modes in both directions.
// Exercise shaping, decoration, scrolling, 3D, font loading and rounded clips.
test.for([
	{frames: [0, 2, 5]},
	{frames: [7, 8]},
	{frames: [11, 14]},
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
			cases: frames.map((frame) => ({composition: verticalCaption, frame})),
		});
	},
);
