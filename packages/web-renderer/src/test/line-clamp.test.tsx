import '../symbol-dispose';
import {test, expect} from 'vitest';
import {server} from 'vitest/browser';
import {drawTextWithSvg} from '../drawing/text/draw-text-with-svg';
import {hasClampedLines} from '../drawing/text/has-clamped-lines';
import {expectNativePixels} from './expect-native-pixels';
import {lineClamp} from './fixtures/text/line-clamp';

test.runIf(server.browser === 'chromium')(
	'paints the ellipsis on the last visible line of clamped text',
	async () => {
		await expectNativePixels({
			columns: 2,
			cases: [0, 3, 4, 5].map((frame) => ({composition: lineClamp, frame})),
		});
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

test.runIf(server.browser === 'chromium')(
	'probes the cascade without changing selectors or leaving a stylesheet',
	() => {
		const sheet = document.createElement('style');
		sheet.textContent = `
			.fixture-cascade {display: var(--mode); --mode: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden}
			.fixture-cascade.override {display: flow-root !important}
			.fixture-cascade.ordinary {display: flow-root}
			.fixture-cascade.ordinary[style] {display: -webkit-box}
		`;
		const node = document.createElement('div');
		node.className = 'fixture-cascade';
		document.body.append(sheet, node);
		const sheets = [...document.adoptedStyleSheets];
		const observer = new MutationObserver(() => {});
		observer.observe(node, {attributes: true, attributeFilter: ['style']});
		try {
			expect(hasClampedLines(node, getComputedStyle(node))).toBe(true);
			expect(node.hasAttribute('style')).toBe(false);
			expect(observer.takeRecords()).toHaveLength(0);
			expect(document.adoptedStyleSheets).toEqual(sheets);
			node.classList.add('ordinary');
			expect(hasClampedLines(node, getComputedStyle(node))).toBe(false);
			node.classList.replace('ordinary', 'override');
			const original = 'display:-webkit-box; -webkit-line-clamp:3!important';
			node.setAttribute('style', original);
			expect(hasClampedLines(node, getComputedStyle(node))).toBe(false);
			expect(node.getAttribute('style')).toBe(original);
			expect(getComputedStyle(node).webkitLineClamp).toBe('3');
		} finally {
			node.remove();
			observer.disconnect();
			sheet.remove();
		}
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps filtered and stacking runs on the per-node path',
	async () => {
		const block = document.createElement('div');
		block.style.cssText =
			'width:120px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;font:24px Arial';
		const span = document.createElement('span');
		span.textContent =
			'A long caption that wraps over a contrasting background';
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
			span.style.backdropFilter = 'invert(1)';
			expect(await draw()).toBe(false);
			block.style.writingMode = 'vertical-rl';
			expect(await draw()).toBe(true);
		} finally {
			block.remove();
		}
	},
);
