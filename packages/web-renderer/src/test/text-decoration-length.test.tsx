import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {
	textDecorationLengthGrid,
	textDecorationLengthGridCells,
	underlineOffsets,
} from './fixtures/text-decoration-length';
import {captureNativeReference, compareNativePixels} from './native-reference';

// Every case and frame is a cell of one grid composition, so the whole matrix
// needs one capture/render per declaration style. Mismatches are attributed per
// cell.
const mismatchedCells = async (math: Blob, px: Blob) => {
	const {diff, mismatchedPixels} = await compareNativePixels(math, px);
	if (diff === null) {
		expect(mismatchedPixels).toBe(0);
		return [];
	}

	const bitmap = await createImageBitmap(diff);
	const canvas = document.createElement('canvas');
	canvas.width = bitmap.width;
	canvas.height = bitmap.height;
	const context = canvas.getContext('2d', {willReadFrequently: true})!;
	context.drawImage(bitmap, 0, 0);
	bitmap.close();
	const {data} = context.getImageData(0, 0, canvas.width, canvas.height);
	let attributed = 0;
	const cells = textDecorationLengthGridCells.flatMap((cell) => {
		let cellPixels = 0;
		for (let y = cell.top; y < cell.top + cell.height; y++) {
			for (let x = cell.left; x < cell.left + cell.width; x++) {
				if (data[(y * canvas.width + x) * 4 + 3] !== 0) cellPixels++;
			}
		}

		attributed += cellPixels;
		return cellPixels ? [`${cell.id}: ${cellPixels}px`] : [];
	});
	return attributed === mismatchedPixels
		? cells
		: [...cells, `outside cells: ${mismatchedPixels - attributed}px`];
};

test('resolves decoration thicknesses like their pixel declarations', async () => {
	const {fixture, reference} = textDecorationLengthGrid;
	const nativeRelative = await captureNativeReference(fixture, 0, {
		omitBackground: false,
	});
	const nativeAbsolute = await captureNativeReference(reference, 0, {
		omitBackground: false,
	});
	expect(
		await mismatchedCells(nativeRelative, nativeAbsolute),
		'native cells differing from their px declaration',
	).toEqual([]);
	const render = async (composition: typeof fixture) =>
		(
			await renderStillOnWeb({
				composition,
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	// This checks declaration equivalence. Native text raster parity remains
	// separately tracked; the existing painter approximates line placement.
	const relative = await render(fixture);
	const absolute = await render(reference);
	expect(
		await mismatchedCells(relative, absolute),
		'rendered cells differing from their px declaration',
	).toEqual([]);
});

test('positions automatic and explicit underline offsets at the native baseline', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	// The second frame isolates the decoration from platform-specific
	// subpixel antialiasing of visible glyphs.
	const reference = await captureNativeReference(underlineOffsets, 1, {
		omitBackground: false,
	});
	const actual = await (
		await renderStillOnWeb({
			composition: underlineOffsets,
			frame: 1,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
});

test('a later underline cannot erase ink from an overlapping token', async () => {
	// White on white only changes pixels if the line paints over black ink.
	const render = async (withUnderline: boolean) =>
		(
			await renderStillOnWeb({
				composition: {
					id: 'Overlap',
					width: 96,
					height: 64,
					fps: 30,
					durationInFrames: 1,
					component: () => (
						<div style={{background: 'white', width: 96, height: 64}}>
							<span
								style={{
									font: '32px monospace',
									color: 'black',
									letterSpacing: -8,
									textDecoration: withUnderline
										? 'underline solid white 3px'
										: 'none',
									textDecorationSkipInk: 'none',
									textUnderlineOffset: -10,
								}}
							>
								H!
							</span>
						</div>
					),
				},
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	const plain = await render(false);
	const decorated = await render(true);
	expect((await compareNativePixels(plain, decorated)).mismatchedPixels).toBe(
		0,
	);
});

test('a downward glyph shadow stays behind the solid underline', async () => {
	const actual = await (
		await renderStillOnWeb({
			composition: underlineOffsets,
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	const bitmap = await createImageBitmap(actual);
	const context = new OffscreenCanvas(80, 64).getContext('2d')!;
	// The shadow cell has an 8px blue shadow and a 2px red underline.
	// Check the interior of both rows without depending on font descent.
	context.drawImage(bitmap, 254, 320, 80, 64, 0, 0, 80, 64);
	bitmap.close();
	const {data} = context.getImageData(0, 0, 80, 64);
	let rows = 0;
	for (let y = 0; y < 64; y++) {
		const row = data.subarray(y * 320, (y + 1) * 320);
		if (
			row.every(
				(channel, i) => channel === (i % 4 === 0 || i % 4 === 3 ? 255 : 0),
			)
		)
			rows++;
	}

	expect(rows).toBe(2);
});
