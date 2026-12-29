import {test} from 'vitest';
import '../symbol-dispose';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {expectNativePixels} from './expect-native-pixels';
import {
	verticalCaption,
	compactVerticalCaption,
	verticalTextFontReady,
} from './fixtures/vertical-caption';

// Eight panels per frame cover the writing modes in both directions.
// Exercise shaping, decoration, scrolling, 3D, font loading and rounded clips.
test('vertical captions match Chromium shaping and placement', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	await verticalTextFontReady;
	// Software Chromium rasterizes rounded edges differently when moved.
	if (hasHardImageEdges()) {
		await expectNativePixels({
			columns: 1,
			cases: [11, 14, 0, 2, 5, 7, 8].map((frame) => ({
				composition: verticalCaption,
				frame,
			})),
		});
		return;
	}

	await expectNativePixels({
		composition: compactVerticalCaption,
		frame: 0,
		scale: 1,
	});
});
test.for([{frames: [15, 16]}, {frames: [17, 18]}])(
	'vertical captions match browser shaping and placement at frames $frames',
	async ({frames}, t) => {
		if (t.task.file.projectName !== 'firefox') {
			t.skip();
			return;
		}

		await verticalTextFontReady;

		await expectNativePixels({
			columns: 1,
			cases: frames.map((frame) => ({
				composition: verticalCaption,
				frame,
			})),
		});
	},
);
