import {expect, test} from 'vitest';
import {server} from 'vitest/browser';
import {getOutsetRadius} from '../drawing/border-radius';
import {getFilterRects} from '../drawing/handle-filter';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {
	cropGridCell,
	expectExactPixels,
	expectNativePixels,
} from './expect-native-pixels';
import {scaledOverflow, overflowClip} from './fixtures/overflow-clip';
import {overflowHidden} from './fixtures/overflow-hidden';
import {overflowHidden3dTransform} from './fixtures/overflow-hidden-3d-transform';
import {testImage} from './utils';

test('Should render overflow: hidden correctly', async () => {
	const still = await renderStillOnWeb({
		licenseKey: 'free-license',
		composition: overflowHidden,
		frame: 0,
		inputProps: {},
	});
	const blob = await still.blob({format: 'png'});
	const {internalState} = still;

	await testImage({
		blob,
		testId: 'overflow-hidden',
		allowedMismatchedPixelRatio: 0.02,
	});

	expect(internalState.getDrawn3dPixels()).toBe(0);
	expect(internalState.getPrecomposedTiles()).toBe(0);
});

test.runIf(server.browser === 'chromium')(
	'keeps rounded overflow aligned with its fill at fractional positions',
	async () => {
		const render = async (frame: number) =>
			(
				await renderStillOnWeb({
					composition: overflowHidden,
					frame,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		for (const frame of [1, 3, 5, 7, 9, 11, 13]) {
			await expectExactPixels(
				overflowHidden,
				await render(frame + 1),
				await render(frame),
			);
		}
	},
);

test('Should render overflow: hidden correctly with 3D transform', async () => {
	const still = await renderStillOnWeb({
		licenseKey: 'free-license',
		composition: overflowHidden3dTransform,
		frame: 0,
		inputProps: {},
	});
	const blob = await still.blob({format: 'png'});
	const {internalState} = still;

	await testImage({
		blob,
		testId: 'overflow-hidden-3d-transform',
		allowedMismatchedPixelRatio: 0.02,
	});

	expect([10000, 11236]).toContain(internalState.getDrawn3dPixels());
	expect(internalState.getPrecomposedTiles()).toBe(1);
});

test.runIf(server.browser === 'chromium')(
	'clips both axes, individual axes, margins, rotations and scroll containers',
	async () => {
		const composition = cropGridCell(overflowClip, {
			left: 40,
			width: 264,
			height: 176,
		});
		await expectNativePixels({
			columns: 3,
			cases: [0, 1, 2, 3, 4, 5, 6, 7, 8, 29, 30, 31].map((frame) => ({
				composition,
				frame,
			})),
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'clips filtered and shadowed descendants without clipping escaped layers',
	async () => {
		await expectNativePixels({
			columns: 3,
			cases: [9, 10, 15, 16, 18, 19, 21, 23, 25].map((frame) => ({
				composition: overflowClip,
				frame,
			})),
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'clips to the padding box when one axis is hidden and the other is clip',
	async () => {
		await expectNativePixels({composition: overflowClip, frame: 32, scale: 1});
	},
);

// A fixed element is positioned against the viewport, not a grid cell.
test.for([12, 24])(
	'keeps a fixed child outside the clip at frame %i',
	async (frame, t) => {
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		await expectNativePixels({composition: overflowClip, frame, scale: 1});
	},
);

test('outset clip margins preserve sharp corners and reduce small radii', () => {
	expect(getOutsetRadius(0, 40)).toBe(0);
	expect(getOutsetRadius(1, 40)).toBeCloseTo(3.925625, 6);
	expect(getOutsetRadius(40, 40)).toBe(80);
});

test('bounds a clipped blur before allocating its canvas', (t) => {
	const element = document.createElement('div');
	element.style.cssText =
		'position:absolute;width:100px;height:100px;outline:0;overflow:clip';
	const child = document.createElement('div');
	child.style.cssText = 'width:100000px;height:100000px';
	element.append(child);
	document.body.append(element);
	t.onTestFinished(() => element.remove());

	// The filter expands by three standard deviations on each side.
	for (const margin of [0, 8]) {
		if (margin && !CSS.supports('overflow-clip-margin', '8px')) continue;
		element.style.overflowClipMargin = margin + 'px';
		const {output: bounds} = getFilterRects({
			ink: null,
			projected: false,
			element,
			omitShadow: null,
			filterRoot: null,
			filter: 'blur(4px)',
		});
		const expected = 124 + 2 * margin;
		expect([bounds.width, bounds.height]).toEqual([expected, expected]);
	}

	// A parent captures the filtered scrollport, not its unbounded contents.
	const parent = document.createElement('div');
	parent.style.cssText = 'position:absolute;width:100px;height:100px;outline:0';
	document.body.append(parent);
	t.onTestFinished(() => parent.remove());
	parent.append(element);
	element.style.filter = 'blur(4px)';
	element.style.background = 'red';
	for (const overflow of ['auto', 'scroll']) {
		element.style.overflow = overflow;
		const {output: outer} = getFilterRects({
			ink: null,
			projected: false,
			element: parent,
			omitShadow: null,
			filterRoot: null,
			filter: 'brightness(0.5)',
		});
		expect([outer.width, outer.height]).toEqual([124, 124]);
	}
});

test.each(['x', 'y'])(
	'bounds only the clipped %s axis before applying blur',
	(axis) => {
		const element = document.createElement('div');
		element.style.cssText =
			'position:absolute;width:100px;height:100px;outline:0;overflow-' +
			axis +
			':clip';
		const child = document.createElement('div');
		child.style.cssText = 'outline:0;width:180px;height:180px';
		child.style[axis === 'x' ? 'width' : 'height'] = '100000px';
		element.append(child);
		document.body.append(element);
		try {
			const {output: bounds} = getFilterRects({
				ink: null,
				projected: false,
				element,
				omitShadow: null,
				filterRoot: null,
				filter: 'blur(4px)',
			});
			expect([bounds.width, bounds.height]).toEqual(
				axis === 'x' ? [124, 204] : [204, 124],
			);
		} finally {
			element.remove();
		}
	},
);

test.runIf(server.browser === 'chromium')(
	'clips scaled fills with visible, clipped and moving siblings',
	async () => {
		await expectNativePixels({
			columns: 3,
			cases: Array.from(
				{length: scaledOverflow.durationInFrames},
				(_, frame) => ({composition: scaledOverflow, frame}),
			),
		});
	},
);
