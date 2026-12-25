import {Img} from 'remotion';
import {expect, test} from 'vitest';
import {calculateObjectFit} from '../drawing/calculate-object-fit';
import {calculateTransforms} from '../drawing/calculate-transforms';
import {
	drawZoomEdges,
	type ImageCropBuffer,
} from '../drawing/draw-cropped-image';
import {setOverflow} from '../drawing/overflow';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectNativePixels} from './expect-native-pixels';
import '../symbol-dispose';
import {border} from './fixtures/border';
import {borderIndividualSides} from './fixtures/border-individual-sides';
import {scaledBorder} from './fixtures/scaled-border';
import {compareNativePixels} from './native-reference';
import {testImage} from './utils';

test('should render border', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: border,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({blob, testId: 'border'});
});

test('should render border with different styles for each side', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: borderIndividualSides,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({blob, testId: 'border-individual-sides'});
});

test('aligns fractional layout before scaling bordered panels', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	// Keep the 150% panel separate to avoid padding the smaller panels.
	await expectNativePixels({
		composition: {...scaledBorder, width: 128, height: 116},
		frame: 1,
		scale: 1,
	});
	await expectNativePixels({
		columns: 1,
		cases: [0, 2, 3, 4, 5, 6, 7].map((frame) => ({
			composition: {...scaledBorder, width: 210, height: 189},
			frame,
		})),
	});
});

test('joins adjacent PNG fills at a shared scaled edge', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const tile = document.createElement('canvas');
	tile.width = 8;
	tile.height = 8;
	tile.getContext('2d')!.fillRect(0, 0, 8, 8);
	const src = tile.toDataURL();
	await expectNativePixels({
		composition: {
			id: 'SplitImages',
			width: 322,
			height: 64,
			durationInFrames: 1,
			fps: 30,
			component: () => (
				<div
					style={{
						position: 'absolute',
						left: 0,
						top: 0,
						width: 161,
						height: 32,
						boxSizing: 'border-box',
						border: '4px solid blue',
						transform: 'scale(2)',
						transformOrigin: '0 0',
						overflow: 'hidden',
						background: 'red',
					}}
				>
					{[0, 1].map((i) => (
						<Img
							key={i}
							src={src}
							style={{
								position: 'absolute',
								left: i ? '50%' : 0,
								top: 0,
								width: '50%',
								height: '100%',
								objectFit: 'fill',
							}}
						/>
					))}
				</div>
			),
		},
		frame: 0,
		scale: 1,
	});
});
for (const kind of ['plain', 'mask', 'blend', 'density', 'shifted']) {
	test(
		'uses a fitted image clip only on the original surface (' + kind + ')',
		async (t) => {
			if (t.task.file.projectName !== 'chromium') return t.skip();
			const panel = document.createElement('div');
			panel.style.cssText =
				'position:absolute;width:100px;height:80px;overflow:hidden;transform:scale(1.25);border:4px solid white';
			const image = new Image();
			image.style.cssText =
				'position:absolute;left:0;top:0;width:100px;height:80px';
			const source = document.createElement('canvas');
			const density = kind === 'density' ? 2 : 1;
			source.width = 200 * density;
			source.height = 160 * density;
			if (kind === 'density') image.srcset = source.toDataURL() + ' 2x';
			else image.src = source.toDataURL();
			if (kind === 'mask')
				image.style.maskImage = 'linear-gradient(black, transparent)';
			if (kind === 'blend') image.style.mixBlendMode = 'multiply';
			if (kind === 'shifted') {
				image.style.overflow = 'visible';
				image.style.objectPosition = '1px 0px';
			}

			panel.append(image);
			document.body.append(panel);
			try {
				await image.decode();
				expect(image.naturalWidth).toBe(200);
				const ctx = new OffscreenCanvas(200, 200).getContext('2d')!;
				ctx.setTransform(1.25, 0, 0, 1.25, 0.25, 0.25);
				const fillClips = new WeakMap<Element, DOMRect>();
				const zero = {horizontal: 0, vertical: 0};
				const restore = setOverflow({
					element: panel,
					ctx,
					computedStyle: getComputedStyle(panel),
					rect: new DOMRect(20, 20, 108, 88),
					fillClips,
					overflowClips: new Set(),
					borderRadius: {
						topLeft: zero,
						topRight: zero,
						bottomLeft: zero,
						bottomRight: zero,
					},
				});
				expect(fillClips.has(image)).toBe(kind === 'plain');
				restore();
				expect(fillClips.has(image)).toBe(false);
			} finally {
				panel.remove();
			}
		},
	);
}

test('keeps rotated and masked gradients aligned with a scaled clip', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const render = async (frame: number, scale = 1) =>
		(
			await renderStillOnWeb({
				composition: scaledBorder,
				scale,
				frame,
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
				inputProps: {},
			})
		).blob({format: 'png'});
	expect
		.soft(
			(await compareNativePixels(await render(8), await render(9)))
				.mismatchedPixels,
		)
		.toBe(0);
	// Clipping the rotated child must not move it relative to the panel.
	expect(
		(await compareNativePixels(await render(14), await render(9)))
			.mismatchedPixels,
	).toBe(0);
	// Both panels snap to (26, 25). Keep the same opaque mask on each gradient.
	expect(
		(await compareNativePixels(await render(10), await render(11)))
			.mismatchedPixels,
	).toBe(0);
	// A nonuniform transform bypasses the canvas zoom optimization.
	expect(
		(await compareNativePixels(await render(12), await render(13)))
			.mismatchedPixels,
	).toBe(0);
	// Keep the inner panel's mask on the same grid as both borders.
	expect(
		(await compareNativePixels(await render(15), await render(16)))
			.mismatchedPixels,
	).toBe(0);
	// Uniform canvas zoom is unavailable at 2×. Keep the background on the panel grid.
	expect
		.soft(
			(await compareNativePixels(await render(17, 2), await render(18, 2)))
				.mismatchedPixels,
		)
		.toBe(0);
	// A mask that also clips its children must retain the outer clip offset.
	expect
		.soft(
			(await compareNativePixels(await render(19), await render(20)))
				.mismatchedPixels,
		)
		.toBe(0);
	// A zoomed child still starts at the snapped padding origin.
	expect(
		(await compareNativePixels(await render(25), await render(26)))
			.mismatchedPixels,
	).toBe(0);
	// SVG, projected, video and scrolled backgrounds retain their local
	// geometry while following the same snapped ancestor clip.
	// Also compare a non-clipping scale around a mask (39), a scrolled
	// clip (41), and inverse zoom on the clip (43), scaled wrapper (45) or plain wrapper (47).
	for (const frame of [27, 29, 31, 33, 35, 37, 39, 41, 43, 45, 47]) {
		expect
			.soft(
				(
					await compareNativePixels(
						await render(frame),
						await render(frame + 1),
					)
				).mismatchedPixels,
				'frame ' + frame,
			)
			.toBe(0);
	}

	// Moving the gradient inside the panel still changes the result.
	expect(
		(await compareNativePixels(await render(35), await render(37)))
			.mismatchedPixels,
	).toBeGreaterThan(0);

	// The outer clip snaps independently of the child's motion path.
	const start = await render(21);
	const moved = await render(23);
	expect(
		(await compareNativePixels(start, moved)).mismatchedPixels,
	).toBeGreaterThan(0);
	expect(
		(await compareNativePixels(start, await render(22))).mismatchedPixels,
	).toBe(0);
	expect(
		(await compareNativePixels(moved, await render(24))).mismatchedPixels,
	).toBe(0);
});
test('skips image scratch buffers without context loss detection', async () => {
	const ctx = new OffscreenCanvas(4, 4).getContext('2d')!;
	Object.defineProperty(ctx, 'isContextLost', {value: undefined});
	const image = new Image();
	image.src = document.createElement('canvas').toDataURL();
	await image.decode();
	const buffers: ImageCropBuffer = new Map();
	const fit = calculateObjectFit({
		objectFit: 'fill',
		visibleOverflow: null,
		quantizePosition: null,
		objectPosition: '50% 50%',
		snapOrigin: null,
		contentOffset: null,
		zoom: 1,
		containerSize: {width: 4, height: 4, left: 0, top: 0},
		intrinsicSize: {width: image.width, height: image.height},
	});
	expect(drawZoomEdges(ctx, image, fit, buffers)).toBe(false);
	expect(buffers.size).toBe(0);
});

test('keeps the child at the scaled padding edge with fractional device borders', (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const root = document.createElement('div');
	root.style.cssText = 'position:fixed;inset:0';
	const panel = document.createElement('div');
	panel.style.cssText =
		'position:absolute;left:6.25px;top:7.25px;width:160px;height:120px;box-sizing:border-box;transform:scale(1.25);transform-origin:0 0;overflow:hidden;border:3.5px solid blue';
	const fill = document.createElement('div');
	fill.style.cssText =
		'position:absolute;inset:0;background:linear-gradient(white,black)';
	root.append(panel);
	panel.append(fill);
	document.body.append(root);
	try {
		const transformStyleCache = new WeakMap();
		const position = (
			element: HTMLElement,
			inset: number,
			isolated = false,
			rightEdge = false,
		) => {
			using plan = calculateTransforms({
				element,
				rootElement: root,
				transformStyleCache,
				isolated,
				layoutTranslation: null,
				filterHandled: null,
				textMeasurement: null,
			});
			const matrix =
				isolated || plan.precompositing.needsSvgClip
					? plan.getSnappedLayer(null)!.matrix
					: plan.totalMatrix;
			const pt = matrix.transformPoint(
				new DOMPoint(
					(rightEdge ? plan.dimensions.right : plan.dimensions.left) + inset,
					plan.dimensions.top + inset,
				),
			);
			return [pt.x, pt.y];
		};

		// Chromium retains 3.5 CSS pixels at DPR 2 and floors to 3 at DPR 1.
		const borderWidth = parseFloat(getComputedStyle(panel).borderLeftWidth);

		const image = document.createElement('img');
		image.style.cssText =
			'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:linear-gradient(white,blue)';
		panel.append(image);
		{
			using plan = calculateTransforms({
				element: image,
				rootElement: root,
				transformStyleCache,
				isolated: false,
				layoutTranslation: null,
				filterHandled: null,
				textMeasurement: null,
			});
			const {matrix, dimensions} = plan.getProjectedFillGeometry(null);
			const pt = matrix.transformPoint(
				new DOMPoint(dimensions.left, dimensions.top),
			);
			expect
				.soft([pt.x, pt.y])
				.toEqual([6 + borderWidth * 1.25, 7 + borderWidth * 1.25]);
		}

		image.remove();
		expect(position(fill, 0)).toEqual(position(panel, borderWidth));

		panel.style.borderWidth = '4px 3.75px 3.75px 4px';
		transformStyleCache.delete(panel);
		const trailing = parseFloat(getComputedStyle(panel).borderRightWidth);
		expect
			.soft(position(fill, 0, false, true)[0])
			.toBe(position(panel, -trailing, false, true)[0]);
		panel.style.borderWidth = '3.5px';
		transformStyleCache.delete(panel);
		const wrapper = document.createElement('div');
		wrapper.style.cssText = 'position:absolute;inset:0;overflow:hidden';
		panel.append(wrapper);
		wrapper.append(fill);
		fill.style.maskImage = 'linear-gradient(black,black)';
		transformStyleCache.delete(fill);
		expect.soft(position(fill, 0)).toEqual(position(wrapper, 0));
		panel.append(fill);
		wrapper.remove();
		fill.style.maskImage = 'none';
		transformStyleCache.delete(fill);
		panel.style.borderWidth = '4px';
		transformStyleCache.delete(panel);
		panel.style.width = '161px';
		fill.style.width = '50%';
		const second = fill.cloneNode() as HTMLDivElement;
		second.style.left = '50%';
		panel.append(second);
		expect.soft(position(fill, 0, false, true)).toEqual(position(second, 0));
		expect
			.soft(position(second, 0, false, true)[0])
			.toBe(position(panel, -4, false, true)[0]);
		panel.style.left = '6px';
		panel.style.top = '7px';
		transformStyleCache.delete(panel);
		expect.soft(position(fill, 0, false, true)).toEqual(position(second, 0));
		panel.style.left = '6.25px';
		panel.style.top = '7.25px';
		transformStyleCache.delete(panel);
		second.remove();
		fill.style.width = '';
		panel.style.width = '160px';
		transformStyleCache.delete(panel);
		transformStyleCache.delete(fill);
		// The inner scaled box preserves its padding edge even without clipping.
		const inner = document.createElement('div');
		inner.style.cssText =
			'position:absolute;left:6px;top:8px;width:96px;height:80px;box-sizing:border-box;transform:scale(1.25);transform-origin:0 0;border:3.5px solid blue';
		panel.append(inner);
		inner.append(fill);
		expect(position(fill, 0)).toEqual(position(inner, borderWidth));

		inner.style.transform = 'none';
		transformStyleCache.delete(inner);
		expect.soft(position(fill, 0)).toEqual(position(inner, borderWidth));

		inner.style.left = '16.375px';
		inner.style.top = '16.625px';
		inner.style.borderWidth = '4px';
		fill.style.maskImage = 'linear-gradient(black,black)';
		transformStyleCache.delete(inner);
		transformStyleCache.delete(fill);
		expect.soft(position(fill, 0)).toEqual(position(inner, 4));

		inner.style.borderWidth = '0';
		inner.style.overflow = 'hidden';
		inner.style.background = 'red';
		transformStyleCache.delete(inner);
		expect.soft(position(fill, 0)).toEqual(position(inner, 0));

		inner.style.width = '76.5px';
		inner.style.left = '6px';
		for (const transform of [
			'none',
			'translateX(0)',
			'translateX(0.375px)',
			'scale(1.25)',
		]) {
			inner.style.transform = transform;
			transformStyleCache.delete(inner);
			expect
				.soft(position(fill, 0, false, true))
				.toEqual(position(inner, 0, false, true));
		}

		inner.style.transform = 'none';
		inner.style.borderWidth = '4px';
		transformStyleCache.delete(inner);
		expect
			.soft(position(fill, 0, false, true)[0])
			.toEqual(position(inner, 0, false, true)[0] - 4 * 1.25);
		inner.style.width = '96px';
		inner.style.left = '16.375px';
		inner.style.borderWidth = '3.5px';
		transformStyleCache.delete(inner);
		inner.append(wrapper);
		wrapper.append(fill);
		transformStyleCache.delete(wrapper);
		transformStyleCache.delete(fill);
		expect.soft(position(fill, 0)).toEqual(position(wrapper, 0));
		fill.style.maskImage = 'none';
		transformStyleCache.delete(fill);
		expect.soft(position(fill, 0)).toEqual(position(wrapper, 0));
		inner.append(fill);
		wrapper.remove();
		fill.style.maskImage = 'linear-gradient(black,black)';
		transformStyleCache.delete(fill);
		inner.style.borderWidth = '4px';
		inner.style.transform = 'rotate(90deg)';
		transformStyleCache.delete(inner);
		expect.soft(position(fill, 0)).toEqual(position(inner, 4));

		inner.style.overflow = 'visible';
		inner.style.transform = 'translateX(0)';
		transformStyleCache.delete(inner);
		expect.soft(position(fill, 0)).toEqual(position(inner, 4));

		inner.style.transform = 'translateZ(1px)';
		inner.style.transformStyle = 'preserve-3d';
		fill.style.maskImage = 'none';
		fill.style.background = 'radial-gradient(white,black)';
		transformStyleCache.delete(inner);
		transformStyleCache.delete(fill);
		expect.soft(position(fill, 0)).toEqual(position(inner, 4));
		inner.style.transformStyle = '';
		fill.style.background = 'linear-gradient(white,black)';
		inner.style.transform = 'none';
		panel.style.left = '6px';
		panel.style.top = '7px';
		fill.style.maskImage = 'none';
		fill.style.opacity = '0.5';
		transformStyleCache.delete(panel);
		transformStyleCache.delete(inner);
		transformStyleCache.delete(fill);
		expect.soft(position(fill, 0, true)).toEqual(position(inner, 4));

		fill.style.opacity = '1';
		fill.style.background = 'radial-gradient(white,black)';
		fill.style.clipPath = 'inset(0 round 4px)';
		transformStyleCache.delete(fill);
		expect.soft(position(fill, 0)).toEqual(position(inner, 4));
		fill.style.clipPath = '';
		fill.style.background = 'linear-gradient(white,black)';
		fill.style.maskImage = 'linear-gradient(black,black)';
		inner.style.transform = 'scale(1.25)';
		inner.style.left = '6.375px';
		inner.style.width = '96.5px';
		inner.style.height = '80.5px';
		transformStyleCache.delete(inner);
		transformStyleCache.delete(fill);
		expect(position(fill, 0)).toEqual(position(inner, 4));

		// The wrapper and border offsets can cancel in the fill's client rect.
		inner.style.transform = 'none';
		inner.style.left = '16.5px';
		inner.style.top = '16.5px';
		inner.style.width = '96px';
		inner.style.height = '80px';
		inner.style.borderWidth = '3.5px';
		inner.style.overflow = 'hidden';
		fill.style.maskImage = 'none';
		transformStyleCache.delete(fill);
		transformStyleCache.delete(inner);
		if (!Number.isInteger(borderWidth)) {
			expect.soft(position(fill, 0)).toEqual(position(inner, borderWidth));
			inner.style.width = '76.5px';
			inner.style.left = '16.375px';
			transformStyleCache.delete(inner);
			expect
				.soft(position(fill, 0, false, true)[0])
				.toBe(position(inner, -borderWidth, false, true)[0]);
		}
	} finally {
		root.remove();
	}
});

test('keeps the child of a masked fill aligned with its resized padding box', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const render = async (
		nested: boolean,
		kind: 'gradient' | 'filter' | 'image' = 'gradient',
	) => {
		const background = 'radial-gradient(white,blue)';
		const {blob} = await renderStillOnWeb({
			composition: {
				id: 'nested-padding',
				width: 160,
				height: 128,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div
						style={{
							position: 'absolute',
							left: 6,
							top: 8,
							width: 116,
							height: 92,
							overflow: 'hidden',
							transform: 'scale(1.25)',
							transformOrigin: '0 0',
						}}
					>
						<div
							style={{
								position: 'absolute',
								left: 6,
								top: 8,
								width: 76.5,
								height: 60.5,
								border: '4px solid black',
								boxSizing: 'border-box',
								overflow: 'hidden',
								background: 'red',
							}}
						>
							<div
								style={{
									position: 'absolute',
									inset: 0,
									maskImage: 'linear-gradient(black,black)',
									background:
										nested || kind !== 'gradient' ? 'transparent' : background,
								}}
							>
								{kind === 'image' ? (
									<Img
										src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWMQVQn+DwACagGMJ/xI2QAAAABJRU5ErkJggg=="
										style={{
											position: 'absolute',
											inset: 0,
											width: nested ? '100%' : 69,
											height: nested ? '100%' : 53,
											objectFit: 'fill',
										}}
									/>
								) : kind === 'filter' ? (
									<div
										style={{
											position: 'absolute',
											inset: 0,
											filter: 'brightness(2)',
											background: nested ? 'transparent' : background,
										}}
									>
										{nested ? (
											<div
												style={{position: 'absolute', inset: 0, background}}
											/>
										) : null}
									</div>
								) : nested ? (
									<div style={{position: 'absolute', inset: 0, background}} />
								) : null}
							</div>
						</div>
					</div>
				),
			},
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		return blob({format: 'png'});
	};

	for (const kind of ['gradient', 'filter', 'image'] as const) {
		expect
			.soft(
				(
					await compareNativePixels(
						await render(false, kind),
						await render(true, kind),
					)
				).mismatchedPixels,
				kind,
			)
			.toBe(0);
	}
});
