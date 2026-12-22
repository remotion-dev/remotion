import '../symbol-dispose';
import {test, expect} from 'vitest';
import {server} from 'vitest/browser';
import {hasClampedLines} from '../drawing/text/draw-text-with-svg';
import {expectNativePixels} from './expect-native-pixels';
import {lineClamp} from './fixtures/text/line-clamp';

test.runIf(server.browser === 'chromium')(
	'paints the ellipsis on the last visible line of clamped text',
	async () => {
		for (const frame of [0, 3, 4, 5]) {
			await expectNativePixels({composition: lineClamp, frame, scale: 1});
		}
	},
);

test.runIf(server.browser === 'chromium')(
	'does not turn ordinary flow-root overflow into a clamp',
	() => {
		const node = document.createElement('div');
		node.style.cssText =
			'display:flow-root;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;width:160px;height:64px;font:20px/24px Arial';
		node.textContent =
			'A long caption that should fill several lines and overflow the fixed height';
		document.body.append(node);
		try {
			expect(node.scrollHeight).toBeGreaterThan(node.clientHeight);
			expect(hasClampedLines(node, getComputedStyle(node))).toBe(false);
			node.style.display = '-webkit-box';
			expect(hasClampedLines(node, getComputedStyle(node))).toBe(true);
		} finally {
			node.remove();
		}
	},
);
