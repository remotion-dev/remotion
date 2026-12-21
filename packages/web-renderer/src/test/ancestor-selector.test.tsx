import {expect, test} from 'vitest';
import {
	calculateTransforms,
	type TransformStyleCache,
} from '../drawing/calculate-transforms';
import '../symbol-dispose';
import {renderFramesOnWeb} from '../render-still-on-web';
import {captureOpaqueCells} from './expect-native-pixels';
import {ancestorSelector} from './fixtures/ancestor-selector';
import {compareNativePixels} from './native-reference';

test('measurement preserves element and ancestor attribute selectors', async () => {
	// The last frame requires a full-precision Typed OM matrix.
	const length =
		typeof CSSTransformValue === 'undefined'
			? ancestorSelector.durationInFrames - 1
			: ancestorSelector.durationInFrames;
	const frames = await renderFramesOnWeb({
		composition: ancestorSelector,
		frames: Array.from({length}, (_, i) => i),
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const references = await captureOpaqueCells(
		frames.map((_, frame) => ({composition: ancestorSelector, frame})),
		length,
	);
	for (const [frame, result] of frames.entries()) {
		const native = references[frame];
		const actual = await result.blob({format: 'png'});
		expect((await compareNativePixels(native, actual)).mismatchedPixels).toBe(
			0,
		);
	}
});

for (const mode of ['flat', 'preserve-3d', 'contents'] as const) {
	test('cached ancestor keeps perspective behavior for ' + mode, (t) => {
		const root = document.createElement('div');
		root.style.perspective = '400px';
		const wrapper = document.createElement('div');
		if (mode === 'contents') wrapper.style.display = mode;
		else wrapper.style.transformStyle = mode;
		const child = document.createElement('div');
		child.style.cssText = 'width:40px;height:40px;transform:translateZ(100px)';
		wrapper.append(child);
		root.append(wrapper);
		document.body.append(root);
		t.onTestFinished(() => root.remove());
		const transformStyleCache: TransformStyleCache = new WeakMap();
		const options = {
			layoutTranslation: null,
			element: child,
			rootElement: root,
			transformStyleCache,
			isolated: false,
			visibility: null,
			filterHandled: null,
			textMeasurement: null,
		};
		const measure = () => {
			const plan = calculateTransforms(options);
			try {
				return plan.totalMatrix.m44;
			} finally {
				plan[Symbol.dispose]();
			}
		};

		const initial = measure();
		expect(initial).toBeCloseTo(mode === 'flat' ? 1 : 0.75);
		const observer = new MutationObserver(() => {});
		observer.observe(wrapper, {attributeFilter: ['style']});
		try {
			expect(measure()).toBe(initial);
			expect(observer.takeRecords()).toHaveLength(0);
		} finally {
			observer.disconnect();
		}
	});
}
