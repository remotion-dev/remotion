import {test} from 'vitest';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {depthEdges, splitEdges} from './fixtures/depth-edge-cases';

test('matches native depth and split edges in Chromium', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	await expectNativePixels({
		columns: 2,
		cases: [depthEdges, splitEdges].map((composition) => ({
			composition,
			frame: 0,
		})),
	});
});
