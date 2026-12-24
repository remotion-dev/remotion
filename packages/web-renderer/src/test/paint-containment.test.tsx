import {test} from 'vitest';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {paintContainment} from './fixtures/overflow-clip';

test('paint containment clips descendants while layout containment allows overflow', async () => {
	await expectNativePixels({
		columns: 4,
		cases: Array.from(
			{length: paintContainment.durationInFrames},
			(_, frame) => ({composition: paintContainment, frame}),
		),
	});
});
