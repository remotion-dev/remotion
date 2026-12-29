import {test} from 'vitest';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {captionShadow} from './fixtures/text/caption-shadow';

test('text shadows respect fill opacity and stroke paint order', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	await expectNativePixels({
		columns: 3,
		cases: Array.from({length: captionShadow.durationInFrames}, (_, frame) => ({
			composition: captionShadow,
			frame,
		})),
	});
});
