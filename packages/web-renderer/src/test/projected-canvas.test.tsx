import {expect, test} from 'vitest';
import '../symbol-dispose';
import {calculateTransforms} from '../drawing/calculate-transforms';
import {getProjectedCanvas} from '../drawing/get-projected-canvas';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {
	projectedGridOffset,
	projectedSvgTranslation,
} from '../drawing/projected-grid-offset';
import type {NativeGrid} from './expect-native-pixels';
import {expectNativePixels} from './expect-native-pixels';
import {projectedGrid} from './fixtures/projected-grid';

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
	for (const frame of [0, 1, 2, 3])
		grid.cases.push({composition: projectedGrid, frame});
	await expectNativePixels(grid);
});

test('keeps inherited motion separate from the fitted media grid across opacity captures', () => {
	const origin = {
		root: document.createElement('div'),
		includesTranslation: false,
		x: -0.375,
		y: 0.625,
		pendingX: 0.375,
		pendingY: -0.25,
	};
	expect(projectedGridOffset(origin, null)).toEqual({x: 0, y: 0.375});
	expect(projectedGridOffset(origin, {x: 0.375, y: -0.25})).toEqual({
		x: 0.375,
		y: 0.125,
	});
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

test('counts a projected root translation once when aligning its SVG', (t) => {
	if (!/Chrome\/|Chromium\//.test(navigator.userAgent)) return t.skip();
	const root = document.createElement('div');
	root.style.cssText =
		'position:fixed;left:8px;top:12px;translate:0.375px 0.25px';
	const element = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	element.style.cssText = 'display:block;width:24px;height:16px';
	root.append(element);
	document.body.append(root);
	try {
		const box = root.getBoundingClientRect();
		const origin = {
			root,
			includesTranslation: true,
			x: box.x,
			y: box.y,
			pendingX: null,
			pendingY: null,
		};
		using plan = calculateTransforms({
			layoutTranslation: projectedSvgTranslation(origin, {
				x: 0,
				y: 0,
				scrollRoot: null,
			}),
			filterHandled: null,
			textMeasurement: null,
			element,
			rootElement: root,
			transformStyleCache: new WeakMap(),
			isolated: false,
		});
		expect([plan.dimensions.x, plan.dimensions.y]).toEqual([8.375, 12.25]);
	} finally {
		root.remove();
	}
});
