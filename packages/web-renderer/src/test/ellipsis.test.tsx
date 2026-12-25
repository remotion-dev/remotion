import '../symbol-dispose';
import {expect, test} from 'vitest';
import {server} from 'vitest/browser';
import {drawTextWithSvg} from '../drawing/text/draw-text-with-svg';
import {expectNativePixels} from './expect-native-pixels';
import {ellipsis} from './fixtures/text/ellipsis';

test.runIf(server.browser === 'chromium')(
	'truncates flex items and inline runs at the content edge',
	async () => {
		await expectNativePixels({
			columns: 2,
			cases: [0, 7].map((frame) => ({composition: ellipsis, frame})),
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'leaves inline backdrop filters and stacking contexts with the compositor',
	async () => {
		const block = document.createElement('div');
		block.style.cssText =
			'width:120px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font:24px Arial';
		const span = document.createElement('span');
		span.textContent = 'A long title over a split background';
		block.append(span);
		document.body.append(block);
		try {
			const draw = () =>
				drawTextWithSvg({
					textMask: null,
					block,
					rootElement: document.body,
					precedingFloats: new WeakMap(),
					parentRect: block.getBoundingClientRect(),
					contextToDraw: new OffscreenCanvas(120, 48).getContext('2d')!,
					overflow: null,
					snapTranslation: null,
				});
			expect(await draw()).toBe(true);
			span.style.viewTransitionName = 'caption';
			expect(await draw()).toBe(false);
			span.style.viewTransitionName = 'none';
			const animation = span.animate(
				[{opacity: 1}, {opacity: 1}, {opacity: 0}],
				1000,
			);
			animation.pause();
			animation.currentTime = 100;
			expect(getComputedStyle(span).opacity).toBe('1');
			expect(await draw()).toBe(false);
			animation.cancel();
			span.style.willChange = 'color';
			expect(await draw()).toBe(true);
			span.style.willChange = 'opacity';
			expect(await draw()).toBe(false);
			block.style.writingMode = 'vertical-rl';
			expect(await draw()).toBe(true);
			block.style.writingMode = 'horizontal-tb';
			span.style.willChange = 'auto';
			span.style.backdropFilter = 'blur(4px)';
			expect(await draw()).toBe(false);
			block.style.writingMode = 'vertical-rl';
			expect(await draw()).toBe(true);
		} finally {
			block.remove();
		}
	},
);
