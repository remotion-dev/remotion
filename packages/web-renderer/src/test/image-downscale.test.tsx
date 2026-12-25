import {expect, test, vi} from 'vitest';
import {page} from 'vitest/browser';
import {drawDomElement} from '../drawing/draw-dom-element';
import {makeInternalState} from '../internal-state';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {
	expectExactPixels,
	expectNativePixels,
	makeNativeGrid,
} from './expect-native-pixels';
import {
	ImageDownscale,
	imageDownscale,
	makeImage,
	magnifiedCrops,
	transformedImageCrop,
} from './fixtures/image-downscale';
import type {NativeFixture} from './native-reference';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('matches native downscaled raster images', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	// Native cover/none paint can change Chrome's decoded resolution for a
	// later still. Give each reference a fresh URL for identical PNG bytes.
	// Keep the export URL unchanged across sizes and revisit frame zero.
	const png = await (await fetch(makeImage())).blob();
	const cases = [0, 2, 5, 6, 7, 9, 10, 13, 22, 0].map((frame, index) => {
		const source = URL.createObjectURL(png);
		t.onTestFinished(() => URL.revokeObjectURL(source));
		return {
			composition: {
				...imageDownscale,
				id: 'image-downscale-' + index,
				component: () => <ImageDownscale source={source} magnified={null} />,
			},
			frame,
		};
	});
	// An extra row shifts Chromium's fractional image sampling along Y.
	const grid = makeNativeGrid({columns: cases.length, cases}, 'white');
	const {innerWidth, innerHeight} = window;
	t.onTestFinished(() => page.viewport(innerWidth, innerHeight));
	await page.viewport(grid.width, grid.height);
	const reference = await captureNativeReference(grid, 0, {
		omitBackground: false,
	});
	const actual = new OffscreenCanvas(grid.width, grid.height).getContext('2d')!;
	for (const [index, {frame}] of cases.entries()) {
		const still = await renderStillOnWeb({
			composition: imageDownscale,
			frame,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		actual.drawImage(await still.canvas(), index * grid.cellWidth, 0);
	}

	await expectExactPixels(grid, reference, await actual.canvas.convertToBlob());
});

test('magnified crops do not sample across the visible source edges', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	// The two unscaled source crops have the same viewport. Keep two CSS
	// pixels of white beyond the image at (16, 16) in each cell.
	const crops = magnifiedCrops.map((crop, frame) => ({
		composition: {
			...imageDownscale,
			width: ('width' in crop ? crop.width : 160) + 18,
			height: ('height' in crop ? crop.height : 120) + 18,
			durationInFrames: magnifiedCrops.length,
			component: () => <ImageDownscale magnified source={null} />,
		},
		frame,
	}));
	const pair = makeNativeGrid({columns: 2, cases: crops.slice(0, 2)}, 'white');
	await expectNativePixels({composition: pair, frame: 0, scale: 2});
	await expectNativePixels({...crops[2], scale: 2});
});

test('fits fractional cover images before rounding the transformed crop', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	await expectNativePixels({
		columns: 3,
		cases: [0, 1, 2].map((frame) => ({
			composition: transformedImageCrop,
			frame,
		})),
	});
});

test('applies the ancestor offset only once to a rotating cover image', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const render = async (frame: number) =>
		(
			await renderStillOnWeb({
				composition: transformedImageCrop,
				frame,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	expect(
		(await compareNativePixels(await render(3), await render(4)))
			.mismatchedPixels,
	).toBe(0);
});

const getDrawArgs = (
	image: HTMLImageElement | HTMLCanvasElement,
	contextToDraw: OffscreenCanvasRenderingContext2D,
) => ({
	contextToDraw,
	backdrop: null,
	snapLayoutBox: null,
	dimensions: new DOMRect(
		0,
		0,
		contextToDraw.canvas.width,
		contextToDraw.canvas.height,
	),
	computedStyle: getComputedStyle(image),
});

test('restores the sampling quality after drawing a downscaled image', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const image = new Image();
	image.src = makeImage();
	await image.decode();
	document.body.append(image);
	t.onTestFinished(() => image.remove());
	const contextToDraw = new OffscreenCanvas(128, 80).getContext('2d');
	if (!contextToDraw) throw new Error('Missing 2D context');
	using state = makeInternalState();
	const draw = drawDomElement(image, state, false, null, null);
	for (const quality of ['low', 'high'] as const) {
		contextToDraw.imageSmoothingQuality = quality;
		await draw(getDrawArgs(image, contextToDraw));
		expect(contextToDraw.imageSmoothingQuality).toBe(quality);
	}
});

test('draws directly when 2D context loss detection is unavailable', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const image = new Image();
	image.style.objectFit = 'cover';
	image.src = makeImage();
	await image.decode();
	document.body.append(image);
	t.onTestFinished(() => image.remove());
	const ctx = new OffscreenCanvas(160, 120).getContext('2d');
	if (!ctx) throw new Error('Missing 2D context');
	Object.defineProperty(ctx, 'isContextLost', {value: undefined});
	using state = makeInternalState();
	await drawDomElement(
		image,
		state,
		false,
		null,
		null,
	)(getDrawArgs(image, ctx));
	expect(state.imageCropBuffer.size).toBe(0);
	expect(ctx.getImageData(80, 60, 1, 1).data[3]).toBe(255);
});

for (const detectLoss of [true, false]) {
	test(`clears transparent pixels between rounded canvas frames (loss detection: ${detectLoss})`, async (t) => {
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		const canvas = document.createElement('canvas');
		canvas.style.borderRadius = '8px';
		document.body.append(canvas);
		t.onTestFinished(() => canvas.remove());
		const source = canvas.getContext('2d');
		const ctx = new OffscreenCanvas(120, 80).getContext('2d');
		if (!source || !ctx) throw new Error('Missing 2D context');
		if (!detectLoss)
			Object.defineProperty(ctx, 'isContextLost', {value: undefined});
		ctx.rotate(0.1);
		using state = makeInternalState();
		source.fillStyle = 'red';
		source.fillRect(0, 0, canvas.width, canvas.height);
		const draw = () =>
			drawDomElement(
				canvas,
				state,
				false,
				null,
				null,
			)(getDrawArgs(canvas, ctx));
		await draw();
		const scratch = state.imageCropBuffer.get(canvas);
		expect(Boolean(scratch)).toBe(detectLoss);
		expect([...ctx.getImageData(60, 40, 1, 1).data]).toEqual([255, 0, 0, 255]);

		// A partially transparent second frame must replace the cached pixels.
		source.clearRect(0, 0, canvas.width, canvas.height);
		source.fillStyle = 'blue';
		source.fillRect(0, 0, canvas.width / 2, canvas.height);
		ctx.clearRect(0, 0, 120, 80);
		await draw();
		expect(state.imageCropBuffer.get(canvas)).toBe(scratch);
		expect([...ctx.getImageData(25, 40, 1, 1).data]).toEqual([0, 0, 255, 255]);
		expect([...ctx.getImageData(90, 40, 1, 1).data]).toEqual([0, 0, 0, 0]);
	});
}

test('a transparent replacement clears the previous crop', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const image = new Image();
	image.style.objectFit = 'cover';
	image.style.objectPosition = '100% 100%';
	document.body.append(image);
	t.onTestFinished(() => image.remove());
	const contextToDraw = new OffscreenCanvas(160, 120).getContext('2d');
	if (!contextToDraw) throw new Error('Missing 2D context');
	using state = makeInternalState();
	const draw = drawDomElement(image, state, false, null, null);
	let first: OffscreenCanvasRenderingContext2D | null = null;
	const blank = document.createElement('canvas');
	blank.width = 512;
	blank.height = 320;
	for (const [index, src] of [makeImage(), blank.toDataURL()].entries()) {
		image.src = src;
		await image.decode();
		contextToDraw.clearRect(0, 0, 160, 120);
		await draw(getDrawArgs(image, contextToDraw));
		if (index === 0) {
			first = state.imageCropBuffer.get(image)?.current ?? null;
			const cached = state.imageCropBuffer.get(image)?.cached;
			expect(cached).toBeTruthy();
			const repaint = () => draw(getDrawArgs(image, contextToDraw));
			await repaint();
			expect(state.imageCropBuffer.get(image)?.cached).toBe(cached);
			const before = contextToDraw.getImageData(0, 0, 160, 120).data;
			image.style.objectPosition = '0% 0%';
			await repaint();
			expect(state.imageCropBuffer.get(image)?.cached?.left).toBe(0);
			expect(state.imageCropBuffer.get(image)?.cached).toBe(cached);
			const after = contextToDraw.getImageData(0, 0, 160, 120).data;
			expect(after.some((value, i) => value !== before[i])).toBe(true);
			// A restored context is available again but its backing store is empty.
			if (!first) throw new Error('Missing crop buffer');

			first.clearRect(0, 0, first.canvas.width, first.canvas.height);
			first.canvas.dispatchEvent(new Event('contextrestored'));
			contextToDraw.clearRect(0, 0, 160, 120);
			await repaint();
			expect(
				contextToDraw
					.getImageData(0, 0, 160, 120)
					.data.every((value, i) => value === after[i]),
			).toBe(true);

			image.dispatchEvent(new Event('load'));
			expect(state.imageCropBuffer.get(image)?.cached).toBeNull();
			await repaint();

			expect(first).not.toBeNull();
		} else {
			expect(state.imageCropBuffer.get(image)?.current ?? null).toBe(first);
		}

		expect(contextToDraw.getImageData(80, 60, 1, 1).data[3]).toBe(
			index === 0 ? 255 : 0,
		);
	}
});

// Two 2048 × 2048 RGBA surfaces exactly fill the 32 MiB budget.
// Smaller sources hit the separate eight-element limit first.
test.for([
	{limit: 2, size: 2048},
	{limit: 8, size: 512},
])(
	'evicts the least recently drawn photo after $limit cached $size px images',
	async ({limit, size}, t) => {
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		const contextToDraw = new OffscreenCanvas(160, 120).getContext('2d');
		if (!contextToDraw) throw new Error('Missing 2D context');
		const source = document.createElement('canvas');
		source.width = size;
		source.height = size;
		const src = source.toDataURL();
		const photos = Array.from({length: limit + 1}, () => {
			const image = new Image();
			image.style.objectFit = 'cover';
			image.src = src;
			document.body.append(image);
			t.onTestFinished(() => image.remove());
			return image;
		});
		await Promise.all(photos.map((image) => image.decode()));
		const state = makeInternalState();
		const paint = (image: HTMLImageElement) =>
			drawDomElement(
				image,
				state,
				false,
				null,
				null,
			)(getDrawArgs(image, contextToDraw));
		const cache = state.imageCropBuffer;
		try {
			for (const photo of photos.slice(0, limit)) await paint(photo);
			const first = cache.get(photos[0])?.cached;
			const second = cache.get(photos[1]);
			expect(first).toBeTruthy();
			expect(second?.cached).toBeTruthy();
			photos[0].style.objectPosition = '50% 100%';
			await paint(photos[0]);
			await paint(photos[limit]);
			expect(cache.size).toBe(limit);
			expect(cache.get(photos[0])?.cached).toBe(first);
			expect(cache.has(photos[1])).toBe(false);
			expect(second?.current.canvas.width).toBe(0);
			expect(second?.cached).toBeNull();
		} finally {
			state[Symbol.dispose]();
		}

		expect(cache.size).toBe(0);
	},
);

const responsiveCrops = [
	{kind: 'img', density: 2, fractional: false, filter: 'none'},
	{kind: 'picture', density: 2, fractional: false, filter: 'none'},
	{kind: 'img', density: 1, fractional: true, filter: 'none'},
	{kind: 'picture', density: 2, fractional: true, filter: 'none'},
	{kind: 'img', density: 2, fractional: true, filter: 'brightness(1)'},
	{kind: 'picture', density: 1, fractional: true, filter: 'blur(3px)'},
];

test.for([false, true])(
	'cover crops responsive img and picture sources (fractional %s)',
	async (fractional, t) => {
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		const canvas = document.createElement('canvas');
		canvas.width = 512;
		canvas.height = 320;
		const ctx = canvas.getContext('2d');
		if (!ctx) throw new Error('Missing 2D context');
		ctx.fillStyle = 'red';
		ctx.fillRect(0, 0, 512, 320);
		ctx.fillStyle = 'blue';
		ctx.fillRect(256, 0, 256, 320);
		ctx.fillStyle = 'green';
		ctx.fillRect(0, 160, 512, 160);
		const src = canvas.toDataURL();
		const cases = responsiveCrops
			.filter((c) => c.fractional === fractional)
			.map(({kind, density, filter}) => {
				const srcSet = src + ' ' + density + 'x';
				const style = {
					display: 'block',
					position: 'absolute',
					left: fractional ? 16.375 : 0,
					top: fractional ? 16.625 : 0,
					width: fractional ? 159.75 : 160,
					height: fractional ? (filter === 'none' ? 120.75 : 119.75) : 120,
					filter,
					objectFit: 'cover',
				} as const;
				const image = (placement: typeof style) =>
					kind === 'picture' ? (
						<picture>
							<source srcSet={srcSet} />
							<img style={placement} />
						</picture>
					) : (
						<img srcSet={srcSet} style={placement} />
					);
				const composition = {
					...imageDownscale,
					id: kind + '-' + density + 'x-' + filter,
					width: fractional ? 192 : 160,
					height: fractional ? 152 : 120,
					durationInFrames: 1,
					component: () => image(style),
				};
				return {composition, frame: 0, filter, image, style};
			});
		const grid = makeNativeGrid({columns: cases.length, cases}, 'transparent');
		const render = async (composition: NativeFixture) =>
			(
				await renderStillOnWeb({
					composition,
					frame: 0,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		const reference = await captureNativeReference(grid, 0, {
			omitBackground: true,
		});
		await expectExactPixels(grid, reference, await render(grid));
		for (const {composition, filter, image, style} of cases) {
			if (!fractional || filter !== 'none') continue;
			// On an odd-height crop, native Chrome and plain src differ by
			// one channel level at the interior color boundary. Require srcSet
			// to match src exactly there as well as at the clipping edges.
			const odd = {...style, height: 119.75} as const;
			const plain = await render({
				...composition,
				component: () => <img src={src} style={odd} />,
			});
			const responsive = await render({
				...composition,
				component: () => image(odd),
			});
			expect(
				(await compareNativePixels(plain, responsive)).mismatchedPixels,
			).toBe(0);
		}
	},
);

test('keeps fractional scroll displacement in the downscaled destination', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const scroller = document.createElement('div');
	const image = new Image();
	image.src = makeImage();
	await image.decode();
	scroller.append(image);
	document.body.append(scroller);
	t.onTestFinished(() => scroller.remove());
	// Model a compositor exposing fractional offsets on a 1x display.
	Object.defineProperties(scroller, {
		scrollTop: {value: 0.5},
		scrollLeft: {value: 0.25},
	});
	const rect = new DOMRect(
		16 - scroller.scrollLeft,
		16 - scroller.scrollTop,
		128,
		80,
	);
	image.getBoundingClientRect = () => rect;
	const actual = new OffscreenCanvas(160, 112).getContext('2d');
	const expected = new OffscreenCanvas(160, 112).getContext('2d');
	if (!actual || !expected) throw new Error('Missing 2D context');
	using state = makeInternalState();
	await drawDomElement(
		image,
		state,
		false,
		null,
		null,
	)({...getDrawArgs(image, actual), dimensions: rect});
	expected.imageSmoothingQuality = 'medium';
	expected.drawImage(image, rect.x, rect.y, rect.width, rect.height);
	expect(
		(
			await compareNativePixels(
				await expected.canvas.convertToBlob(),
				await actual.canvas.convertToBlob(),
			)
		).mismatchedPixels,
	).toBe(0);
});

test('bounds scratch allocations for magnified responsive crops', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const image = new Image();
	const source = new OffscreenCanvas(512, 320).getContext('2d');
	if (!source) throw new Error('Missing 2D context');
	source.fillStyle = 'red';
	source.fillRect(0, 0, 512, 320);
	const url = URL.createObjectURL(await source.canvas.convertToBlob());
	t.onTestFinished(() => URL.revokeObjectURL(url));
	image.srcset = url + ' 2x';
	image.style.objectFit = 'cover';
	await image.decode();
	document.body.append(image);
	t.onTestFinished(() => image.remove());
	const context = new OffscreenCanvas(64, 64).getContext('2d');
	if (!context) throw new Error('Missing 2D context');
	using state = makeInternalState();
	const draw = drawDomElement(image, state, false, null, null);
	// Reject oversized requests before allocating any backing store.
	vi.stubGlobal(
		'OffscreenCanvas',
		class extends OffscreenCanvas {
			constructor(width: number, height: number) {
				if (width > 8192 || height > 8192 || width * height > 8 * 1024 * 1024)
					throw new Error('Oversized scratch canvas ' + width + 'x' + height);

				super(width, height);
			}
		},
	);
	t.onTestFinished(() => {
		vi.unstubAllGlobals();
	});
	const expected = new OffscreenCanvas(64, 64).getContext('2d');
	if (!expected) throw new Error('Missing 2D context');
	// Both surfaces are available here. Compare their RGBA bytes directly
	// to avoid encoding, transferring and decoding two PNGs per draw.
	const checkPixels = (label: string) => {
		const {width, height} = context.canvas;
		const reference = expected.getImageData(0, 0, width, height).data;
		const actual = context.getImageData(0, 0, width, height).data;
		const firstDifference = actual.findIndex(
			(byte, i) => byte !== reference[i],
		);
		expect(firstDifference, label).toBe(-1);
	};

	// The far edges lie outside the filter's reach. A smaller solid box
	// gives the same visible result without allocating the transformed image.
	const box = new OffscreenCanvas(128, 128).getContext('2d');
	if (!box) throw new Error('Missing 2D context');
	box.fillStyle = 'red';
	box.fillRect(0, 0, 128, 128);
	for (const scale of [10, 100]) {
		for (const {filter, offscreen} of [
			{filter: 'brightness(1)', offscreen: false},
			{filter: 'blur(3px)', offscreen: false},
			{filter: 'drop-shadow(-7px -4px 2px blue)', offscreen: false},
			// Only the shadow reaches the output from beyond its left edge.
			{filter: 'drop-shadow(14px 0px 2px blue)', offscreen: true},
		]) {
			context.resetTransform();
			context.clearRect(0, 0, 64, 64);
			context.setTransform(
				scale,
				0,
				0,
				scale,
				offscreen ? -400 * scale - 2 : 16,
				16,
			);
			context.filter = filter;
			await draw({
				...getDrawArgs(image, context),
				dimensions: new DOMRect(0, 0, 400, 300),
			});
			expect(context.getTransform().a).toBe(scale);
			expect(context.filter).toBe(filter);
			expected.clearRect(0, 0, 64, 64);
			expected.filter = filter;
			expected.drawImage(box.canvas, offscreen ? -130 : 16, 16);
			checkPixels(filter + ' at ' + scale + 'x');
		}
	}

	// The frame fits by itself, but not with blur padding.
	// Put the crop edge just before the midpoint to expose tile seams.
	for (const horizontal of [true, false]) {
		context.canvas.width = horizontal ? 8192 : 64;
		expected.canvas.width = context.canvas.width;
		context.canvas.height = horizontal ? 64 : 8192;
		expected.canvas.height = context.canvas.height;
		const x = horizontal ? 4093 : 16;
		const y = horizontal ? 16 : 4093;
		context.setTransform(100, 0, 0, 100, x, y);
		context.filter = 'blur(3px)';
		context.globalAlpha = 0.6;
		await draw({
			...getDrawArgs(image, context),
			dimensions: new DOMRect(0, 0, 400, 300),
		});
		expected.filter = context.filter;
		expected.globalAlpha = 0.6;
		expected.drawImage(
			box.canvas,
			x,
			y,
			horizontal ? 5000 : 128,
			horizontal ? 128 : 5000,
		);
		checkPixels(horizontal ? 'horizontal seam' : 'vertical seam');
	}
});

test.for([
	[23, 24],
	[42, 43],
])(
	'keeps the same crop between frames %i and %i',
	async ([first, second], t) => {
		if (t.task.file.projectName !== 'chromium') return t.skip();
		const render = async (frame: number) =>
			(
				await renderStillOnWeb({
					composition: imageDownscale,
					frame,
					inputProps: {},
					licenseKey: 'free-license',
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		expect(
			(await compareNativePixels(await render(first), await render(second)))
				.mismatchedPixels,
		).toBe(0);
	},
);

test('matches cover images when the image or its wrapper scales or rotates', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	// Keep the 180° rotations (20 and 31) in the first row. Chromium can
	// round their stripe colors differently across the tile boundary at y=256.
	for (const frames of [
		[18, 19, 20, 21, 14, 15, 16, 17],
		[29, 30, 31, 32, 25, 26, 27, 28, 33, 34, 35, 36, 37, 38, 39, 40],
	]) {
		await expectNativePixels({
			columns: 4,
			cases: frames.map((frame) => ({composition: imageDownscale, frame})),
		});
	}
});

test('aligns natural-size images and cover crops inside fading layers', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	// The scaled layer starts at 18.4px. Its matrix already rounded the offset.
	await expectNativePixels({
		columns: 2,
		cases: [
			{composition: {...imageDownscale, width: 64, height: 40}, frame: 41},
			{composition: {...imageDownscale, width: 100, height: 100}, frame: 43},
		],
	});
});
