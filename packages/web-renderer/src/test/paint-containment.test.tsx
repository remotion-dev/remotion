import {expect, test} from 'vitest';
import {clipsSubtree} from '../drawing/overflow-clip';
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

test('a non-replaced inline does not trap a fixed descendant inside a clip', (t) => {
	const clip = document.createElement('div');
	clip.style.overflow = 'clip';
	const span = document.createElement('span');
	span.style.contentVisibility = 'auto';
	const fixed = document.createElement('span');
	fixed.style.position = 'fixed';
	span.append(fixed);
	clip.append(span);
	document.body.append(clip);
	t.onTestFinished(() => clip.remove());
	expect(clipsSubtree(clip, getComputedStyle(clip), null)).toBe(false);
});
