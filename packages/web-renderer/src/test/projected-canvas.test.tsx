import {expect, test} from 'vitest';
import {
	getProjectedCanvas,
	isClippedCanvasGroup,
} from '../drawing/get-projected-canvas';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import type {NativeGrid} from './expect-native-pixels';
import {expectNativePixels} from './expect-native-pixels';
import {tiltedOverlay} from './fixtures/tilted-overlay';
import {compareNativePixels} from './native-reference';

test('projects canvas detail before reducing it to CSS pixels', async (t) => {
	if (
		t.task.file.projectName !== 'chromium' ||
		!navigator.gpu ||
		hasHardImageEdges()
	)
		return t.skip();
	const grid: NativeGrid = {
		columns: 2,
		cases: [
			{density: 1},
			{density: 2},
			{density: 4},
			{density: 2, hidden: true},
			{density: 2, background: '#000'},
			{density: 4, background: '#223344'},
			{density: 2, before: true},
			{density: 4, after: true, background: '#223344'},
		].map(({density, hidden, background, before, after}) => ({
			composition: {
				id:
					before || after
						? 'HiddenSibling' + density
						: hidden
							? 'HiddenCanvas'
							: (background ? 'PaintedCanvas' : 'ProjectedCanvas') + density,
				width: 160,
				height: 112,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
						<div
							style={{
								position: 'absolute',
								left: 24,
								top: 24,
								width: 112,
								height: 64,
								background,
								transform: 'perspective(180px) rotateY(30deg)',
							}}
						>
							{before ? <canvas style={{display: 'none'}} /> : null}
							<canvas
								ref={(canvas) => {
									if (!canvas) return;
									const ctx = canvas.getContext('2d')!;
									ctx.fillStyle = 'white';

									for (let x = 8; x < 112; x += 8)
										ctx.fillRect(
											x * density,
											12 * density,
											density,
											40 * density,
										);
								}}
								width={112 * density}
								height={64 * density}
								style={{
									position: 'absolute',
									inset: 0,
									width: 112,
									height: 64,
									opacity: hidden ? 0 : 1,
								}}
							/>
							{after ? <div style={{display: 'none'}}>Next</div> : null}
						</div>
					</div>
				),
			},
			frame: 0,
		})),
	};
	for (const frame of [0, 1])
		grid.cases.push({composition: tiltedOverlay, frame});
	await expectNativePixels(grid);
});

test('samples a transformed canvas from its original bitmap', async (t) => {
	if (
		t.task.file.projectName !== 'chromium' ||
		hasHardImageEdges() ||
		!(await navigator.gpu?.requestAdapter())
	)
		return t.skip();
	await expectNativePixels({
		composition: {
			id: 'TiltedCanvas',
			width: 162,
			height: 48,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
					{[2, 0.5].map((density, i) => (
						<canvas
							key={density}
							ref={(canvas) => {
								if (!canvas) return;
								const ctx = canvas.getContext('2d')!;
								ctx.fillStyle = 'white';
								ctx.fillRect(0, 0, canvas.width, 4 * density);
								for (let x = 4; x < 44; x += 4)
									ctx.fillRect(
										x * density,
										6 * density,
										Math.max(1, density),
										20 * density,
									);
							}}
							width={48 * density}
							height={32 * density}
							style={{
								position: 'absolute',
								left: 3 + i * 54,
								top: 8,
								width: 48,
								height: 32,
								transform: 'perspective(90px) rotateY(30deg)',
							}}
						/>
					))}
					<canvas
						ref={(canvas) => {
							if (!canvas) return;
							const ctx = canvas.getContext('2d')!;
							ctx.fillStyle = 'white';
							for (let x = 8; x < 88; x += 8) ctx.fillRect(x + 1, 24, 1, 40);
						}}
						width={96}
						height={128}
						style={{
							position: 'absolute',
							left: 111,
							top: 8,
							width: 48,
							height: 32,
							objectFit: 'cover',
							objectPosition: '50% 25%',
							transform: 'rotateY(60deg)',
						}}
					/>
				</div>
			),
		},
		frame: 0,
		scale: 1,
	});
});

test('keeps fractional source coordinates when projecting a fitted canvas', (t) => {
	const canvas = document.createElement('canvas');
	canvas.width = 301;
	canvas.height = 160;
	canvas.style.cssText =
		'display:block;width:100px;height:80px;object-fit:cover;object-position:25% 50%;overflow:hidden';
	document.body.append(canvas);
	t.onTestFinished(() => canvas.remove());
	const project = () =>
		getProjectedCanvas(
			canvas,
			getComputedStyle(canvas),
			new DOMRect(0, 0, 100, 80),
			new WeakMap(),
		);
	// Cover places the bitmap between -12.625 and 137.875 CSS pixels.
	// Snap those edges to -13 and 138, but keep the source crop fractional.
	const plane = project();
	expect(plane?.bitmap).toEqual({x: -13, y: 0, width: 151, height: 80});
	expect(plane?.source).toMatchObject({
		x: (13 * 301) / 151,
		y: 0,
		width: (100 * 301) / 151,
		height: 160,
	});
	canvas.style.borderRadius = '8px';
	expect(project()).toBeNull();
	canvas.style.borderRadius = '0';
	canvas.height = 1;
	canvas.width = 8193;
	expect(project()).toBeNull();
});

test('uses layout resolution only for a curved corner or visible overlay', () => {
	const host = document.createElement('div');
	host.style.cssText =
		'position:fixed;left:0;top:0;width:100px;height:80px;overflow:hidden';
	const canvas = document.createElement('canvas');
	canvas.style.cssText = 'display:block;width:100%;height:100%';
	const overlay = document.createElement('div');
	overlay.style.cssText = 'position:absolute;inset:0;background:red';
	const visibility = new WeakMap<Element, string>();
	visibility.set(canvas, 'visible');
	host.append(canvas);
	document.body.append(host);
	const project = () =>
		getProjectedCanvas(
			host,
			getComputedStyle(host),
			new DOMRect(0, 0, 100, 80),
			visibility,
		);
	const grouped = () =>
		isClippedCanvasGroup(host, getComputedStyle(host), visibility);
	try {
		canvas.style.objectFit = 'contain';
		expect(project()?.canvas).toBe(canvas);
		host.style.backgroundColor = 'white';
		expect(project()).toBeNull();
		host.style.backgroundColor = 'transparent';
		for (const radius of ['0%', '10px / 0%', '0px 5px / 5px 0px']) {
			host.style.borderRadius = radius;
			expect(grouped(), radius).toBe(false);
		}

		host.style.borderRadius = '0 10% 0 0';
		expect(project()).toBeNull();
		expect(grouped()).toBe(true);
		host.style.borderRadius = '0';
		host.append(overlay);
		expect(project()).toBeNull();
		visibility.set(overlay, 'collapse');
		expect(grouped()).toBe(false);
		visibility.set(overlay, 'visible');
		expect(grouped()).toBe(true);
		overlay.style.backgroundColor = 'color(srgb 1 0 0 / 0)';
		expect(grouped()).toBe(false);
		overlay.style.backgroundColor = 'red';
		visibility.set(canvas, 'collapse');
		expect(grouped()).toBe(false);
	} finally {
		host.remove();
	}
});

test('keeps tilted canvas detail when doubling export resolution', async (t) => {
	if (
		t.task.file.projectName !== 'chromium' ||
		hasHardImageEdges() ||
		!(await navigator.gpu?.requestAdapter())
	)
		return t.skip();
	const render = async (size: number, wrapped: boolean, invert: boolean) =>
		(
			await renderStillOnWeb({
				composition: {
					id: 'ScaledTilt',
					width: 64 * size,
					height: 48 * size,
					durationInFrames: 1,
					fps: 30,
					component: () => {
						const plane = {
							position: 'absolute',
							left: 8 * size,
							top: 8 * size,
							width: 48 * size,
							height: 32 * size,
							transform: `perspective(${90 * size}px) rotateY(30deg)`,
						} as const;
						const bitmap = (
							<canvas
								ref={(canvas) => {
									if (!canvas) return;
									const ctx = canvas.getContext('2d')!;
									ctx.fillStyle = 'white';
									for (let x = 16; x < 176; x += 16) ctx.fillRect(x, 24, 4, 80);
								}}
								width={192}
								height={128}
								style={
									wrapped
										? {display: 'block', width: '100%', height: '100%'}
										: plane
								}
							/>
						);
						return (
							<div
								style={{
									position: 'absolute',
									inset: 0,
									background: invert ? '#7953ac' : 'transparent',
								}}
							>
								{wrapped ? (
									<div
										style={{
											...plane,
											overflow: invert ? 'visible' : 'hidden',
											filter: invert ? 'invert(1)' : 'none',
										}}
									>
										{bitmap}
									</div>
								) : (
									bitmap
								)}
							</div>
						);
					},
				},
				frame: 0,
				scale: 2 / size,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	const reference = await render(2, false, false);
	for (const wrapped of [false, true]) {
		const result = await compareNativePixels(
			reference,
			await render(1, wrapped, false),
		);
		expect(result.mismatchedPixels).toBe(0);
	}

	// A filtered texture should sample the same stripes at both export scales.
	const inverted = await compareNativePixels(
		await render(2, true, true),
		await render(1, true, true),
	);
	expect(inverted.mismatchedPixels).toBe(0);
});
