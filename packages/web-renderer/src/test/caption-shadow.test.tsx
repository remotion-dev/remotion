import {test} from 'vitest';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {captionShadow} from './fixtures/text/caption-shadow';

test('text shadows retain their own opacity with transparent and translucent fills', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	await expectNativePixels({
		columns: 3,
		cases: [0, 1, 2, 3, 4, 5].map((frame) => ({
			composition: captionShadow,
			frame,
		})),
	});
});
