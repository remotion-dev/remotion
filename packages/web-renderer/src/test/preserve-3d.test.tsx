import {expect, test} from 'vitest';
import {page, server} from 'vitest/browser';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {sortPlanes} from '../drawing/sort-planes';
import {renderFramesOnWeb, renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {
	expectExactPixels,
	expectNativePixels,
	makeNativeGrid,
} from './expect-native-pixels';
import {independentPlane} from './fixtures/independent-plane';
import {largePreserve3DContext} from './fixtures/large-preserve-3d-context';
import {wideFlatPlane} from './fixtures/oversized-flat-plane';
import {perspectiveHorizon} from './fixtures/perspective-horizon';
import {
	flattenedOpacityGroups,
	preserve3d,
	preserve3dAxisAligned,
	preserve3dRotated,
	translucentFaces,
	viewportZooms,
} from './fixtures/preserve-3d';
import {tiltedMask} from './fixtures/tilted-mask';
import {captureNativeReference, compareNativePixels} from './native-reference';
import {testImage} from './utils';

const [fractionalZoom, ...croppedZooms] = viewportZooms;

test('sizes a preserve-3d plane independently of its distant child', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const reference = await captureNativeReference(independentPlane, 0, {
		omitBackground: false,
	});
	const still = await renderStillOnWeb({
		composition: independentPlane,
		frame: 0,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const actual = await still.blob({format: 'png'});
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
	// Allow padding around the two planes, but no texture spanning the gap.
	expect(still.internalState.getDrawn3dPixels()).toBeLessThan(1300000);
});

test(
	'orders preserve-3d planes like native paint',
	{timeout: 60_000},
	async (t) => {
		const {innerWidth, innerHeight} = window;
		t.onTestFinished(() => page.viewport(innerWidth, innerHeight));
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		await page.viewport(1280, Math.max(720, preserve3dAxisAligned.height));
		for (const composition of [
			largePreserve3DContext,
			wideFlatPlane,
			flattenedOpacityGroups,
			preserve3dAxisAligned,
			perspectiveHorizon,
			fractionalZoom,
			...(!hasHardImageEdges() ? [translucentFaces] : []),
		]) {
			// Chromium culls composited planes outside the viewport even when
			// the screenshot includes the entire element.
			if (
				composition.width > window.innerWidth ||
				composition.height > window.innerHeight
			) {
				await page.viewport(
					Math.max(window.innerWidth, composition.width),
					Math.max(window.innerHeight, composition.height),
				);
			}

			const reference = await captureNativeReference(composition, 0, {
				omitBackground: false,
			});
			const actual = await (
				await renderStillOnWeb({
					composition,
					frame: 0,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});

			expect(
				(await compareNativePixels(reference, actual)).mismatchedPixels,
				composition.id,
			).toBe(0);
		}
	},
);

// Compare frames within a single export so both sides use the same WebGL context.
const renderTiltedMask = (start: number) =>
	renderFramesOnWeb({
		composition: tiltedMask,
		allowHtmlInCanvas: false,
		frames: [start, start + 1, start + 2],
		inputProps: {},
		licenseKey: 'free-license',
	});

test.each([0, 3, 6, 9, 12, 15, 21, 24, 27])(
	'a distant child cannot black out a tilted mask at frame %i',
	async (start) => {
		const [right, left, withoutChild] = await renderTiltedMask(start);
		const control = await withoutChild.blob({format: 'png'});
		for (const frame of [right, left]) {
			const actual = await frame.blob({format: 'png'});
			const comparison = await compareNativePixels(control, actual);
			expect(
				comparison.mismatchedPixels,
				comparison.evidence ?? undefined,
			).toBe(0);
		}
	},
);

// A missing blur in both frames would also pass an exact control comparison.
test.runIf(server.browser === 'chromium').each([21, 24, 27])(
	'retains the blurred edge in a tilted mask at frame %i',
	async (start) => {
		const [result] = await renderTiltedMask(start);
		const bitmap = await createImageBitmap(await result.blob({format: 'png'}));
		try {
			const ctx = new OffscreenCanvas(320, 180).getContext('2d')!;
			ctx.drawImage(bitmap, 0, 0);
			const red = ctx.getImageData(start === 21 ? 80 : 75, 70, 1, 1).data[0];
			expect(red).toBeGreaterThan(0);
			expect(red).toBeLessThan(start === 21 ? 204 : 255);
		} finally {
			bitmap.close();
		}
	},
);

test('a distant child leaves visible overflow intact with mask-clip no-clip', async () => {
	for (const frame of await renderTiltedMask(18)) {
		const bitmap = await createImageBitmap(await frame.blob({format: 'png'}));
		try {
			const ctx = new OffscreenCanvas(320, 180).getContext('2d')!;
			ctx.drawImage(bitmap, 0, 0);
			// The no-child control paints white here in WebKit and lime in
			// Chromium and Firefox. Adding a distant child must preserve it.
			expect([...ctx.getImageData(202, 60, 1, 1).data]).toEqual(
				server.browser === 'webkit' ? [255, 255, 255, 255] : [0, 255, 0, 255],
			);
			expect([...ctx.getImageData(62, 60, 1, 1).data]).toEqual([
				255, 0, 0, 255,
			]);
		} finally {
			bitmap.close();
		}
	}
});

test('renders rotated preserve-3d scenes and perspective', async () => {
	await page.viewport(1280, 720);
	const blob = await (
		await renderStillOnWeb({
			composition: preserve3dRotated,
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});

	await testImage({blob, testId: 'preserve-3d-rotated'});
});

test('keeps short clip lines when a thin plane crosses another plane', () => {
	const plane = (item: string, depth: number) => ({
		item,
		polygon: [
			[0, 0, -depth],
			[100, 0, depth],
			[100, 0.03, depth],
			[0, 0.03, -depth],
		],
		clip: [],
	});
	const sorted = sortPlanes([plane('flat', 0), plane('tilted', 1)]);
	expect(sorted.map(({item, clip}) => [item, clip.length])).toEqual([
		['tilted', 1],
		['flat', 0],
		['tilted', 1],
	]);
});

test('preserves stripe edges at the viewport boundary across 3D zoom levels', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const grid = makeNativeGrid(
		{
			columns: 4,
			cases: croppedZooms.map((composition) => ({composition, frame: 0})),
		},
		'white',
	);
	const reference = await captureNativeReference(grid, 0, {
		omitBackground: false,
	});
	// Each export must still crop its projected plane against its own viewport.
	// Only the browser reference and the final pixel comparison share a grid.
	const actual = new OffscreenCanvas(grid.width, grid.height);
	const context = actual.getContext('2d')!;
	for (const [index, composition] of croppedZooms.entries()) {
		const still = await renderStillOnWeb({
			composition,
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const canvas = await still.canvas();
		expect([canvas.width, canvas.height], composition.id).toEqual([
			grid.cellWidth,
			grid.cellHeight,
		]);
		context.drawImage(
			canvas,
			(index % grid.columns) * grid.cellWidth,
			Math.floor(index / grid.columns) * grid.cellHeight,
		);
	}

	await expectExactPixels(grid, reference, await actual.convertToBlob());
});

test.for(['transparent padding', 'striped mask'] as const)(
	'keeps projected shadow edges stable with %s',
	async (mode, t) => {
		const masked = mode === 'striped mask';
		if (t.task.file.projectName !== 'chromium' || hasHardImageEdges())
			return t.skip();
		const render = async (control: boolean) =>
			(
				await renderStillOnWeb({
					composition: {
						...preserve3dRotated,
						width: 180,
						height: 180,
						component: () => (
							<div
								style={{
									position: 'absolute',
									inset: 0,
									background: 'white',
									perspective: 400,
								}}
							>
								<div
									style={{
										position: 'absolute',
										left: 40,
										top: 60,
										width: 48,
										height: 50,
										background: 'red',
										transform: masked
											? 'scaleX(3) rotateY(-15deg)'
											: 'scaleX(1.5) rotateY(-15deg)',
										maskImage: masked
											? 'repeating-linear-gradient(90deg, black 0 1px, transparent 1px 2px)'
											: undefined,
										// A neutral leading filter forces the general texture path.
										filter: masked
											? control
												? 'brightness(1) drop-shadow(-12px 12px blue)'
												: 'drop-shadow(-12px 12px blue)'
											: `drop-shadow(-12px 12px blue) drop-shadow(${control ? 0 : 200}px 0 transparent)`,
									}}
								/>
							</div>
						),
					},
					frame: 0,
					inputProps: {},
					licenseKey: 'free-license',
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		expect(
			(await compareNativePixels(await render(true), await render(false)))
				.mismatchedPixels,
		).toBe(0);
	},
);

test('Firefox keeps a motion path on its own face behind a hidden card', async (t) => {
	if (t.task.file.projectName !== 'firefox') return t.skip();
	const tile = {position: 'absolute', width: 12, height: 12} as const;
	await expectNativePixels({
		composition: {
			id: 'MotionPathBackface',
			width: 48,
			height: 24,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div style={{...preserve3d, background: 'black'}}>
					<div
						style={{
							...preserve3d,
							transform: 'rotateY(180deg)',
							backfaceVisibility: 'hidden',
						}}
					>
						<div style={{...tile, background: 'red'}} />
						<div
							style={{
								...tile,
								background: 'lime',
								offsetPath: 'path("M12 12 H36")',
								offsetDistance: '50%',
							}}
						/>
					</div>
				</div>
			),
		},
		frame: 0,
		scale: 1,
	});
});

test('keeps animated and generated planes behind a hidden card', async (t) => {
	if (t.task.file.projectName === 'webkit') return t.skip();
	const tile = {
		position: 'absolute',
		width: 12,
		height: 12,
		background: 'lime',
	} as const;
	await expectNativePixels({
		composition: {
			id: 'AnimatedFace',
			width: 48,
			height: 24,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div style={{...preserve3d, background: 'black'}}>
					<style>
						{
							'.projected-badge::before { content:"";position:absolute;left:18px;top:0;width:12px;height:12px;background:red;transform:rotateY(180deg); }'
						}
					</style>
					<div
						style={{
							...preserve3d,
							transform: 'rotateY(180deg)',
							backfaceVisibility: 'hidden',
						}}
					>
						<div
							ref={(node) => {
								if (!node) return;
								const animation = node.animate(
									[
										{transform: 'none'},
										{transform: 'none'},
										{transform: 'translateX(2px)'},
									],
									1000,
								);
								animation.pause();
								animation.currentTime = 250;
							}}
							style={tile}
						/>
						<div
							ref={(node) => {
								if (!node) return;
								const animation = node.animate(
									[{opacity: 1}, {opacity: 0.5}],
									1000,
								);
								animation.pause();
								animation.currentTime = 250;
							}}
							style={{...tile, left: 16}}
						/>
						<div
							className="projected-badge"
							style={{
								...tile,
								left: 0,
								width: 48,
								top: 12,
								background: 'transparent',
								perspective: 100,
							}}
						/>
					</div>
				</div>
			),
		},
		frame: 0,
		scale: 1,
	});
});
