import {expect, test} from 'vitest';
import '../symbol-dispose';
import {parseBorderRadius} from '../drawing/border-radius';
import {drawRoundedFill} from '../drawing/rounded-fill';
import {makeInternalState} from '../internal-state';
import {renderFramesOnWeb} from '../render-still-on-web';
import {
	cropGridCell,
	expectNativePixels,
	expectNativePixelsWithRounding,
	makeNativeGrid,
	expectExactPixels,
} from './expect-native-pixels';
import {roundedFills} from './fixtures/rounded-fills';
import {captureNativeReference} from './native-reference';

// The batch below already exercises the translucent shape changes at 5–7.
// Isolation changes antialiasing on these edges, so keep the remaining cases separate.
test.for([0, 2, 3, 4, 8])(
	'matches native rounded background edges at frame %i',
	async (frame, t) => {
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		await expectNativePixelsWithRounding({
			composition: roundedFills,
			frame,
			scale: 1,
			// Only frame 8 fades the rounded box.
			maxRgbDelta: frame === 8 ? 1 : 0,
		});
	},
);

test('updates painted corners when only the shape changes in a batch', async (t) => {
	if (
		t.task.file.projectName !== 'chromium' ||
		!CSS.supports('corner-shape', 'bevel')
	) {
		t.skip();
		return;
	}

	const frames = [5, 6, 7];
	const batch = await renderFramesOnWeb({
		composition: roundedFills,
		frames,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	// Keep the batch at its original size. Align each reference to a 256px
	// tile so software Chromium preserves the translucent corner coverage.
	const composition = cropGridCell(roundedFills, {
		left: 0,
		width: 256,
		height: roundedFills.height,
	});
	const grid = makeNativeGrid(
		{
			columns: frames.length,
			cases: frames.map((frame) => ({composition, frame})),
		},
		'white',
	);
	const reference = await captureNativeReference(grid, 0, {
		omitBackground: false,
	});
	const actual = new OffscreenCanvas(grid.width, grid.height).getContext('2d')!;
	actual.fillStyle = 'white';

	for (const [column, result] of batch.entries()) {
		const left = column * grid.cellWidth;
		actual.drawImage(await result.canvas(), left, 0);
		actual.fillRect(
			left + roundedFills.width,
			0,
			grid.cellWidth - roundedFills.width,
			grid.cellHeight,
		);
	}

	await expectExactPixels(grid, reference, await actual.canvas.convertToBlob());
});

test('avoids image resampling for a fractional device-space origin', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const element = document.createElement('div');
	element.style.cssText =
		'width:100px;height:100px;border-radius:12px;background:linear-gradient(90deg, red 50%, blue 50%)';
	document.body.appendChild(element);
	try {
		const ctx = new OffscreenCanvas(180, 180).getContext('2d')!;
		using state = makeInternalState();
		ctx.scale(1.5, 1.5);
		const style = getComputedStyle(element);
		const corners = parseBorderRadius({
			borderRadius: style.borderRadius,
			width: 100,
			height: 100,
		});
		const paint = (x: number, y: number) =>
			drawRoundedFill({
				decoration: {
					slices: null,
					hasFilter: false,
					clipPath: style.clipPath,
					corners,
				},
				backgroundColor: style.backgroundColor,
				ctx,
				element,
				style,
				rasterImageLoaderState: state.rasterImageLoaderState,
				rect: new DOMRect(x, y, 100, 100),
			});
		expect(await paint(2, 2)).toBe(true);
		expect(await paint(1, 2)).toBe(false);
		expect(await paint(2, 1)).toBe(false);

		element.style.outline = '1px solid black';
		expect(await paint(2, 2)).toBe(false);
		element.style.outlineOffset = '1px';
		expect(await paint(2, 2)).toBe(true);
	} finally {
		element.remove();
	}
});

test('aligns transformed rounded fills at fractional positions', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	await expectNativePixels({
		columns: 2,
		cases: [9, 10, 11, 12].map((frame) => ({
			composition: {...roundedFills, width: 256, height: 256},
			frame,
		})),
	});
});
