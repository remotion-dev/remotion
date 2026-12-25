import {loadFont} from '@remotion/fonts';
import {expect, test} from 'vitest';
import {page} from 'vitest/browser';
import {calculateTransforms} from '../drawing/calculate-transforms';
import {getSvgClipForPrecompositing} from '../drawing/clip-path';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectNativePixels} from './expect-native-pixels';
import '../symbol-dispose';
import {
	scaledInsetLabel,
	scaledInsetCanvas,
	fractionalCanvasWipe,
	scaledInsetBackground,
} from './fixtures/clip-path-inset';
import {
	flattenedInset,
	layeredInset,
	roundedInsets,
	transformedInset,
	hiddenInsetBackface,
	nestedInset,
	projectedInsets,
} from './fixtures/rounded-insets';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('clips layered and transformed insets like native paint', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	await loadFont({
		family: 'Inset Bangers',
		url: new URL('../../../example/public/bangers.woff2', import.meta.url).href,
	});
	// Keep all five 160px scenes at their original vertical origin.
	// Moving curved clips down a row changes edge coverage in Chrome.
	const fixtures = [
		transformedInset,
		flattenedInset,
		layeredInset,
		hiddenInsetBackface,
		nestedInset,
	];
	await page.viewport(
		fixtures.length * transformedInset.width,
		transformedInset.height,
	);
	await expectNativePixels({
		columns: fixtures.length,
		cases: fixtures.map((composition) => ({composition, frame: 0})),
	});
});

test.for([
	fractionalCanvasWipe,
	scaledInsetLabel,
	scaledInsetBackground,
	roundedInsets,
])('clips $id like native paint', async (composition, t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	// Match the capture viewport to the exported frame. Software Chrome
	// rasterizes curved edges differently across larger viewport tiles.
	await page.viewport(composition.width, composition.height);
	const reference = await captureNativeReference(composition, 0, {
		omitBackground: false,
	});
	const still = await renderStillOnWeb({
		composition,
		frame: 0,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const actual = await still.blob({format: 'png'});
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);

	// A whole CSS pixel at x=53 becomes a half-covered pixel at 0.5x.
	if (composition.id === fractionalCanvasWipe.id) {
		const half = await renderStillOnWeb({
			composition: {
				...fractionalCanvasWipe,
				width: 96,
				height: 64,
			},
			scale: 0.5,
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		expect(
			(await compareNativePixels(reference, await half.blob({format: 'png'})))
				.mismatchedPixels,
		).toBe(0);
	}
});

test('keeps an inset group flat during capture and restores authored priorities', () => {
	const element = document.createElement('div');
	element.style.setProperty('clip-path', 'inset(8px round 16px)', 'important');
	element.style.setProperty('transform-style', 'preserve-3d', 'important');
	document.body.appendChild(element);
	try {
		const clip = element.style.clipPath;
		{
			using transforms = calculateTransforms({
				clipSurface: null,
				layoutTranslation: null,
				filterHandled: null,
				textMeasurement: null,
				element,
				rootElement: element,
				transformStyleCache: new WeakMap(),
				isolated: false,
			});
			expect(transforms.precompositing.needsSvgClip).toBe(clip);
			expect(getComputedStyle(element).clipPath).toBe('none');
			expect(getComputedStyle(element).transformStyle).toBe('flat');
		}

		expect(element.style.clipPath).toBe(clip);
		expect(element.style.transformStyle).toBe('preserve-3d');
		expect(element.style.getPropertyPriority('clip-path')).toBe('important');
		expect(element.style.getPropertyPriority('transform-style')).toBe(
			'important',
		);
	} finally {
		element.remove();
	}
});

test('a zoomed canvas keeps the same samples when the rounded corners are outside the viewport', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const render = async (frame: number) => {
		const still = await renderStillOnWeb({
			composition: scaledInsetCanvas,
			frame,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		return still.blob({format: 'png'});
	};

	expect(
		(await compareNativePixels(await render(0), await render(1)))
			.mismatchedPixels,
	).toBe(0);
});

test('clips projected insets like native paint', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	await page.viewport(160, 320);
	await expectNativePixels({
		columns: 1,
		cases: projectedInsets.map((composition) => ({composition, frame: 0})),
	});
});

test('keeps partial wipe coverage through reflections and fractional capture origins', (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const parent = document.createElement('div');
	parent.style.cssText =
		'position:fixed;left:0;top:0;width:48px;height:32px;overflow:hidden;transform:scaleX(-1)';
	const layer = document.createElement('div');
	layer.style.cssText =
		'position:absolute;left:-15.75px;top:-16px;width:80px;height:64px;transform:scale(1.25)';
	layer.append(document.createElement('canvas'));
	parent.append(layer);
	document.body.append(parent);
	try {
		// The right inset maps to x=17.5 after reflection, not x=30.
		const clip = 'inset(0px 35px 0px 0px round 6px)';
		expect(getSvgClipForPrecompositing(clip, layer, false, null)).toBe(clip);
		parent.style.transform = 'none';
		layer.style.left = '-16px';
		// The edge at x=29 lands on x=29.5 in the translated opacity layer.
		const aligned = 'inset(0px 36px 0px 0px round 6px)';
		expect(
			getSvgClipForPrecompositing(aligned, layer, false, {
				scale: 1,
				x: 0,
				y: 0,
			}),
		).toBeNull();
		expect(
			getSvgClipForPrecompositing(aligned, layer, false, {
				scale: 1,
				x: -0.5,
				y: 0,
			}),
		).toBe(aligned);
		// The measured edge is x=30. Snapping the overflow host to -16
		// moves it to x=30.25 when canvas zoom paints the clip.
		layer.style.left = '-16.25px';
		layer.style.overflow = 'hidden';
		expect(
			getSvgClipForPrecompositing(clip, layer, false, {
				scale: 1,
				x: 0,
				y: 0,
			}),
		).toBe(clip);
	} finally {
		parent.remove();
	}
});
