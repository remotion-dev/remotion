import {test, expect} from 'vitest';
import {page, server} from 'vitest/browser';
import {createsStackingContext} from '../drawing/isolation';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectNativePixels} from './expect-native-pixels';
import {
	clippedLayer,
	autoLayers,
	mixedLayers,
	nestedOrder,
	positiveLayers,
	stackingContextSiblings,
} from './fixtures/stacking-context-siblings';
import {testImage} from './utils';

test('orders atomic stacking-context siblings', async () => {
	await page.viewport(
		stackingContextSiblings.width,
		stackingContextSiblings.height,
	);
	for (const frame of [0, 1]) {
		const still = await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: stackingContextSiblings,
			frame,
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const blob = await still.blob();

		await testImage({
			blob,
			testId: `stacking-context-siblings-${frame}`,
			threshold: 0,
			allowedMismatchedPixelRatio: 0,
		});
	}
});

test('orders stacked layers across wrappers and nested flex and grid items', async () => {
	const positiveFrames =
		server.browser === 'chromium'
			? [0, 2, 3, 5, 6, 9, 10, 12, 13, 15, 17, 18, 20, 22, 24, 25]
			: [];
	await expectNativePixels({
		columns: server.browser === 'chromium' ? 7 : 3,
		cases: [
			...Array.from({length: autoLayers.durationInFrames}, (_, frame) => ({
				composition: autoLayers,
				frame,
			})),
			...positiveFrames.map((frame) => ({composition: positiveLayers, frame})),
			...Array.from({length: nestedOrder.durationInFrames}, (_, frame) => ({
				composition: nestedOrder,
				frame,
			})),
		],
	});
});

test.runIf(server.browser === 'chromium')(
	'paints captions above in-flow images and respects negative and grid layers',
	async () => {
		await expectNativePixels({
			columns: 2,
			cases: Array.from({length: mixedLayers.durationInFrames}, (_, frame) => ({
				composition: mixedLayers,
				frame,
			})),
		});
	},
);

test('keeps an opaque caption in its own layer midway through a scroll animation', async (t) => {
	if (!CSS.supports('animation-timeline', 'scroll()')) {
		t.skip();
		return;
	}

	const container = document.createElement('div');
	container.style.cssText = 'height:100px;overflow:auto';
	container.innerHTML =
		'<style>@keyframes scroll-caption {from {opacity:0} 40%,to {opacity:1}}</style><div style="height:300px;animation:scroll-caption auto linear both;animation-timeline:scroll()"></div>';
	document.body.appendChild(container);
	t.onTestFinished(() => container.remove());
	container.scrollTop = 100;
	const caption = container.querySelector('div')!;
	const [animation] = caption.getAnimations();
	await animation.ready;
	await new Promise((resolve) => requestAnimationFrame(resolve));
	const timing = animation.effect!.getComputedTiming();
	expect(timing.progress).toBeCloseTo(0.5);
	if (
		typeof timing.localTime === 'number' &&
		typeof timing.activeDuration === 'number'
	) {
		expect(timing.localTime).toBe(timing.activeDuration / 2);
	} else {
		expect(String(timing.localTime)).toBe('50%');
	}

	expect(getComputedStyle(caption).opacity).toBe('1');
	expect(createsStackingContext(caption)).toBe(true);
});

test('applies will-change z-index only where a z-index would take effect', (t) => {
	const container = document.createElement('div');
	const child = document.createElement('div');
	child.style.willChange = 'z-index';
	container.appendChild(child);
	document.body.appendChild(container);
	t.onTestFinished(() => container.remove());
	expect(createsStackingContext(child)).toBe(false);
	child.style.position = 'relative';
	expect(createsStackingContext(child)).toBe(true);
	child.style.position = 'static';
	for (const display of ['flex', 'grid']) {
		container.style.display = display;
		expect(createsStackingContext(child)).toBe(true);
	}
});

test('keeps the overflow clip when ordering a single positioned child', async () => {
	await expectNativePixels({
		columns: 4,
		cases: Array.from({length: clippedLayer.durationInFrames}, (_, frame) => ({
			composition: clippedLayer,
			frame,
		})),
	});
});
