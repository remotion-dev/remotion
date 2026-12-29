import {expect, test, vi} from 'vitest';
import {page} from 'vitest/browser';
import {calculateTransforms} from '../drawing/calculate-transforms';
import {
	getClipTemplate,
	getClipTextPath,
	parseClipPath,
} from '../drawing/clip-path';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {
	mixedClipShapes,
	clipPathShapes,
	clipPathReferences,
} from './fixtures/clip-path';
import {clipPathCircle} from './fixtures/clip-path-circle';
import {clipPathDescendantFilterObjectBox} from './fixtures/clip-path-descendant-filter';
import {clipPathPolygonFillRules} from './fixtures/clip-path-polygon-fill-rules';
import {clipPathRectangleDescendantFilter} from './fixtures/clip-path-rectangle-descendant-filter';
import {clipScaledFilter} from './fixtures/clip-path-rectangle-union';
import {ClipMath, insetClipAxes} from './fixtures/inset-clip-axes';
import {captureNativeReference, compareNativePixels} from './native-reference';
import {testCompositions, testImage} from './utils';

test('measures side radii from the clip center on each axis', () => {
	const rect = new DOMRect(12, 18, 120, 80);
	expect(parseClipPath('circle(at 25% 50%)', rect)).toEqual({
		type: 'circle',
		cx: 42,
		cy: 58,
		radius: 30,
	});
	expect(
		parseClipPath('ellipse(farthest-side closest-side at 25% 25%)', rect),
	).toEqual({type: 'ellipse', cx: 42, cy: 38, rx: 90, ry: 20});
	expect(parseClipPath('circle(farthest-side at -20px 40px)', rect)).toEqual({
		type: 'circle',
		cx: -8,
		cy: 58,
		radius: 140,
	});
});

test('a clip on a clipPath intersects all shapes at export scale', async () => {
	const scale = 2;
	const still = await renderStillOnWeb({
		composition: {
			id: 'NestedClip',
			width: 96,
			height: 64,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div style={{position: 'absolute', inset: 0, background: 'white'}}>
					<svg width="0" height="0" style={{position: 'absolute'}}>
						<defs>
							<clipPath id="stripe" transform="translate(20 8)">
								<rect width={56} height={48} />
							</clipPath>
							<clipPath id="bars" clipPath="url(#stripe)">
								<rect width={96} height={24} clipPath="url(#stripe)" />
								<rect y={36} width={96} height={28} />
							</clipPath>
						</defs>
					</svg>
					<div
						style={{
							position: 'absolute',
							inset: 0,
							background: 'blue',
							clipPath: 'url(#bars)',
						}}
					/>
				</div>
			),
		},
		frame: 0,
		scale,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const ctx = (await still.canvas()).getContext('2d')!;
	const pixel = (x: number, y: number) =>
		Array.from(ctx.getImageData(x * scale, y * scale, 1, 1).data);
	const blue = [0, 0, 255, 255];
	const white = [255, 255, 255, 255];

	// The upper bar also references the stripe. Scale it only once.
	expect(pixel(22, 10)).toEqual(blue);
	expect(pixel(18, 10)).toEqual(white);
	expect(pixel(22, 6)).toEqual(white);
	expect(pixel(48, 30)).toEqual(white);
	// The lower bar is clipped by the container alone.
	expect(pixel(74, 54)).toEqual(blue);
	expect(pixel(78, 54)).toEqual(white);
	expect(pixel(74, 58)).toEqual(white);
});

test('renders circle and ellipse side radii like equivalent explicit lengths', async () => {
	const pairs = [
		['circle()', 'circle(40px)'],
		['ellipse()', 'ellipse(60px 40px)'],
		['circle(at 25% 50%)', 'circle(30px at 30px 40px)'],
		['ellipse(at 75% 25%)', 'ellipse(30px 20px at 90px 20px)'],
		['circle(closest-side at 10px 30px)', 'circle(10px at 10px 30px)'],
		['circle(farthest-side at 30px 20px)', 'circle(90px at 30px 20px)'],
		[
			'ellipse(closest-side farthest-side at 25% 25%)',
			'ellipse(30px 60px at 30px 20px)',
		],
		[
			'ellipse(farthest-side closest-side at 25% 25%)',
			'ellipse(90px 20px at 30px 20px)',
		],
		['circle(at right 15px bottom 20px)', 'circle(15px at 105px 60px)'],
		[
			'ellipse(24px closest-side at 50% 20%)',
			'ellipse(24px 16px at 60px 16px)',
		],
		['circle(20px at calc(50% + 10px) 30%)', 'circle(20px at 70px 24px)'],
		[
			'ellipse(closest-side 25% at 20px 30px)',
			'ellipse(20px 20px at 20px 30px)',
		],
	] as const;
	const render = async (index: 0 | 1) => {
		const still = await renderStillOnWeb({
			composition: {
				id: 'radial-clips',
				width: 560,
				height: 300,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div style={{width: 560, height: 300, backgroundColor: 'white'}}>
						{pairs.map((pair, i) => (
							<div
								key={pair[0]}
								style={{
									position: 'absolute',
									left: 10 + (i % 4) * 140,
									top: 10 + Math.floor(i / 4) * 100,
									width: 120,
									height: 80,
									clipPath: pair[index],
									backgroundColor: '#0055ee',
								}}
							/>
						))}
					</div>
				),
			},
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		return still.blob({format: 'png'});
	};

	const actual = await render(0);
	const reference = await render(1);
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
});

test('clips empty insets and resolves percentages and math per axis in insets and polygons', async (t) => {
	// The existing 10% inset has fractional edges in WebKit. Run all new
	// math cases there and share the original capture on Chromium and Firefox.
	const composition =
		t.task.file.projectName === 'webkit'
			? {...insetClipAxes, height: 88, component: ClipMath}
			: insetClipAxes;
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
});

test('matches an SVG disk at every pixel of a solid circle clip in Chromium', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const still = await renderStillOnWeb({
		composition: clipPathCircle,
		frame: 0,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const disk = new Image();
	disk.src =
		'data:image/svg+xml;charset=utf-8,' +
		encodeURIComponent(
			'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><circle cx="100" cy="100" r="75" fill="green"/></svg>',
		);
	await disk.decode();
	const expected = new OffscreenCanvas(200, 200);
	expected.getContext('2d')!.drawImage(disk, 0, 0);
	expect(
		(
			await compareNativePixels(
				await expected.convertToBlob(),
				await still.blob({format: 'png'}),
			)
		).mismatchedPixels,
	).toBe(0);
});

test.for([clipPathShapes, clipPathReferences])(
	'renders $id',
	async (composition) => {
		await page.viewport(composition.width, composition.height);
		const still = await renderStillOnWeb({
			composition,
			frame: composition.durationInFrames - 1,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		await testImage({
			blob: await still.blob({format: 'png'}),
			testId: composition.id,
		});
	},
);

test('preserves descendant filter paint through referenced clips', async (t) => {
	if (!('filter' in OffscreenCanvasRenderingContext2D.prototype)) {
		t.skip();
		return;
	}

	await testCompositions({
		scale: null,
		cases: [
			clipPathDescendantFilterObjectBox,
			clipPathRectangleDescendantFilter,
			clipScaledFilter,
		].map((composition) => ({composition, frame: 1})),
		columns: 3,
		testId: 'clip-path-descendant-filters',
	});
});

// A fill-rule prefix must not be parsed as a coordinate pair.
test.each(['evenodd', 'nonzero'] as const)(
	'Should parse a polygon with the %s fill rule',
	(fillRule) => {
		expect(
			parseClipPath(
				`polygon(${fillRule}, 0% 0%, 100% 0%, 50% 100%)`,
				new DOMRect(10, 20, 200, 100),
			),
		).toEqual({
			type: 'polygon',
			fillRule,
			points: [
				{x: 10, y: 20},
				{x: 210, y: 20},
				{x: 110, y: 120},
			],
		});
	},
);

// Regression for remotion-dev/remotion#12928.
test('Should render polygon fill rules', async () => {
	const still = await renderStillOnWeb({
		licenseKey: 'free-license',
		composition: clipPathPolygonFillRules,
		frame: 0,
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const blob = await still.blob({format: 'png'});

	await testImage({blob, testId: clipPathPolygonFillRules.id});
});

test('restores inline group properties and important priorities after clipping', () => {
	const host = document.createElement('div');
	host.innerHTML =
		'<style>.priority-group {clip-path: url(#priority-clip) !important; opacity: .5 !important}</style><svg width="0" height="0"><defs><clipPath id="priority-clip"><rect width="20" height="20" /></clipPath></defs></svg><div></div>';
	const element = host.lastElementChild as HTMLDivElement;
	element.className = 'priority-group';
	const properties = [
		['mix-blend-mode', 'multiply'],
		['filter', 'opacity(.5)'],
		['mask-image', 'linear-gradient(black, black)'],
	] as const;
	for (const [property, value] of properties) {
		element.style.setProperty(property, value, 'important');
	}

	const before = [
		...properties.map(([property]) => property),
		'clip-path',
		'opacity',
	].map((property) => [
		property,
		element.style.getPropertyValue(property),
		element.style.getPropertyPriority(property),
	]);
	document.body.appendChild(host);
	try {
		const transforms = calculateTransforms({
			layoutTranslation: null,
			filterHandled: null,
			textMeasurement: null,
			element,
			rootElement: element,
			transformStyleCache: new WeakMap(),
			isolated: true,
		});
		try {
			const style = getComputedStyle(element);
			expect(style.clipPath).toBe('none');
			expect(style.opacity).toBe('0.5');
			expect(style.filter).toBe('opacity(1)');
			expect(style.mixBlendMode).toBe('normal');
			expect(style.maskImage).toBe('none');
		} finally {
			transforms[Symbol.dispose]();
		}

		for (const [property, value, priority] of before) {
			expect(element.style.getPropertyValue(property)).toBe(value);
			expect(element.style.getPropertyPriority(property)).toBe(priority);
		}
	} finally {
		host.remove();
	}
});

test('restores multi-rectangle clip group properties and important priorities (KINO-7772)', () => {
	const host = document.createElement('div');
	host.innerHTML =
		'<style>.priority-group {clip-path: url(#union-priority-clip) !important; opacity: .5 !important}</style><svg width="0" height="0"><defs><clipPath id="union-priority-clip"><rect width="10" height="20" /><rect x="10" width="10" height="20" /></clipPath></defs></svg><div></div>';
	const element = host.lastElementChild as HTMLDivElement;
	element.className = 'priority-group';
	const properties = [
		['mix-blend-mode', 'multiply'],
		['filter', 'opacity(.5)'],
		['mask-image', 'linear-gradient(black, black)'],
	] as const;
	for (const [property, value] of properties) {
		element.style.setProperty(property, value, 'important');
	}

	const before = [
		...properties.map(([property]) => property),
		'clip-path',
		'opacity',
	].map((property) => [
		property,
		element.style.getPropertyValue(property),
		element.style.getPropertyPriority(property),
	]);
	document.body.appendChild(host);
	try {
		const transforms = calculateTransforms({
			layoutTranslation: null,
			filterHandled: null,
			textMeasurement: null,
			element,
			rootElement: element,
			transformStyleCache: new WeakMap(),
			isolated: true,
		});
		try {
			const style = getComputedStyle(element);
			expect(style.clipPath).toBe('none');
			expect(style.opacity).toBe('0.5');
			expect(style.filter).toBe('opacity(1)');
			expect(style.mixBlendMode).toBe('normal');
			expect(style.maskImage).toBe('none');
		} finally {
			transforms[Symbol.dispose]();
		}

		for (const [property, value, priority] of before) {
			expect(element.style.getPropertyValue(property)).toBe(value);
			expect(element.style.getPropertyPriority(property)).toBe(priority);
		}
	} finally {
		host.remove();
	}
});

test('clips HTML boxes to mixed SVG shapes and curved primitives', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		await expectNativePixels({
			composition: mixedClipShapes,
			frame: 0,
			scale: 1,
		});
		return;
	}

	// Curved edge antialiasing differs in Chromium. Check
	// the interior and exterior of every cell, including the overlaps.
	const still = await renderStillOnWeb({
		composition: mixedClipShapes,
		frame: 0,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const ctx = (await still.canvas()).getContext('2d')!;
	for (let i = 0; i < 16; i++) {
		const x = (i % 4) * 180 + 18;
		const y = Math.floor(i / 4) * 120 + 16;
		expect([...ctx.getImageData(x + 1, y + 1, 1, 1).data]).toEqual([
			255, 255, 255, 255,
		]);
		expect([...ctx.getImageData(x + 72, y + 44, 1, 1).data]).toEqual([
			40, 87, 231, 255,
		]);
	}
});

test('unions opposite winding directions before clipping descendants', async () => {
	const composition = {
		...mixedClipShapes,
		id: 'clip-union-descendants',
		width: 144,
		height: 88,
		component: () => (
			<div style={{background: 'white', width: 144, height: 88}}>
				<svg width={144} height={88} style={{position: 'absolute'}}>
					<defs>
						<clipPath id="clip-union">
							<rect x="12" y="12" width="120" height="64" />
							<polygon points="44,4 44,84 100,84 100,4" />
						</clipPath>
					</defs>
				</svg>
				<div
					style={{
						position: 'absolute',
						width: 144,
						height: 88,
						background: 'red',
						clipPath: 'url(#clip-union)',
					}}
				>
					<div style={{background: 'blue', width: '50%', height: '100%'}} />
				</div>
			</div>
		),
	};
	await expectNativePixels({composition, frame: 0, scale: 1});
});

test('rasterizes URL clips at the CSS scale of the box and its ancestors', async () => {
	const transform = {transform: 'scale(10)', transformOrigin: '0 0'};
	const composition = {
		id: 'scaled-url-clips',
		width: 400,
		height: 200,
		durationInFrames: 1,
		fps: 30,
		component: () => (
			<div style={{width: 400, height: 200, backgroundColor: 'white'}}>
				<svg width={0} height={0} style={{position: 'absolute'}}>
					<defs>
						<clipPath id="scaled-url-path">
							<path d="M2.3 3.6H18.2V17.1H2.3Z" />
						</clipPath>
						<clipPath id="scaled-url-polygon">
							<polygon points="2.3,3.6 18.2,3.6 18.2,17.1 2.3,17.1" />
						</clipPath>
					</defs>
				</svg>
				<div
					style={{
						position: 'absolute',
						width: 20,
						height: 20,
						backgroundColor: 'blue',
						clipPath: 'url(#scaled-url-path)',
						...transform,
					}}
				/>
				<div
					style={{
						position: 'absolute',
						left: 200,
						width: 20,
						height: 20,
						...transform,
					}}
				>
					<div
						style={{
							width: 20,
							height: 20,
							backgroundColor: 'blue',
							clipPath: 'url(#scaled-url-polygon)',
						}}
					/>
				</div>
			</div>
		),
	};
	const draws = vi.spyOn(
		OffscreenCanvasRenderingContext2D.prototype,
		'drawImage',
	);
	try {
		await expectNativePixels({composition, frame: 0, scale: 1});
		const images = draws.mock.calls
			.map(([source]) => source)
			.filter(
				(source): source is HTMLImageElement =>
					source instanceof HTMLImageElement,
			);
		expect(images).toHaveLength(2);
		for (const image of images) {
			expect(image.naturalWidth).toBeGreaterThanOrEqual(200);
			expect(image.naturalHeight).toBeGreaterThanOrEqual(200);
		}
	} finally {
		draws.mockRestore();
	}
});

test('clips with local SVG use instances and implicitly closed polylines', async () => {
	const composition = {
		id: 'reused-clip-geometry',
		width: 320,
		height: 100,
		fps: 30,
		durationInFrames: 1,
		component: () => (
			<div
				style={{
					width: 320,
					height: 100,
					backgroundColor: 'white',
					display: 'flex',
				}}
			>
				<svg width={0} height={0} style={{position: 'absolute'}}>
					<defs>
						<style>{`#template-block {width:32px} #template-hidden {display:none}`}</style>
						<rect id="template-block" width={14} height={40} />
						<rect id="template-hidden" width={140} height={100} />
						<path
							id="template-path"
							d="M0 0H32V24H0Z"
							transform="translate(4 4)"
						/>
						<clipPath id="instances">
							<use href="#template-hidden" />
							<use href="#template-block" x={100} visibility="hidden" />
							<use href="#template-block" x={8} y={8} />
							<use href="#template-block" x={28} y={28} />
							<use xlinkHref="#template-path" x={72} y={52} />
						</clipPath>
						<clipPath id="open-contour">
							<polyline points="8,8 64,8 64,32 32,32 32,80 8,80" />
						</clipPath>
					</defs>
				</svg>
				<div style={{width: 160, height: 100, clipPath: 'url(#instances)'}}>
					<div
						style={{width: '100%', height: '100%', backgroundColor: 'blue'}}
					/>
				</div>
				<div
					style={{
						width: 160,
						height: 100,
						clipPath: 'url(#open-contour)',
						backgroundColor: 'red',
					}}
				/>
			</div>
		),
	};
	await expectNativePixels({composition, frame: 0, scale: 1});
});

test('rejects non-local or indirect SVG clip templates', () => {
	const namespace = 'http://www.w3.org/2000/svg';
	const svg = document.createElementNS(namespace, 'svg');
	const use = document.createElementNS(namespace, 'use');
	use.id = 'clip-cycle';
	svg.append(use);
	const group = document.createElementNS(namespace, 'g');
	group.id = 'clip-group';
	svg.append(group);
	const rect = document.createElementNS(namespace, 'rect');
	rect.id = 'clip-source';
	svg.append(rect);
	document.body.append(svg);
	try {
		for (const href of ['#clip-cycle', '#clip-group', '#absent', '#%zz']) {
			use.setAttribute('href', href);
			expect(getClipTemplate(use)).toBeNull();
		}

		use.remove();
		const path = document.createElementNS(namespace, 'path');
		path.id = 'clip-curve';
		svg.append(path);
		const textPath = document.createElementNS(namespace, 'textPath');
		textPath.setAttribute('href', '#clip-curve');
		expect(getClipTextPath(textPath)).toBe(path);
		for (const href of [
			'#clip-source',
			'#clip-cycle',
			'https://example.invalid/clip.svg#clip-curve',
		]) {
			textPath.setAttribute('href', href);
			expect(getClipTextPath(textPath)).toBeNull();
		}

		use.setAttribute('href', '#clip-source');
		expect(getClipTemplate(use)).toBe(rect);
		use.setAttribute('href', 'https://example.invalid/clip.svg#clip-source');
		expect(getClipTemplate(use)).toBeNull();
	} finally {
		svg.remove();
	}
});

test('keeps translucent circle compositing when a preserve-3d plane has no children', async () => {
	const render = async (child: boolean) =>
		(
			await renderStillOnWeb({
				composition: {
					...clipPathCircle,
					component: () => (
						<div
							style={{
								width: 200,
								height: 200,
								backgroundColor: 'blue',
								transformStyle: 'preserve-3d',
							}}
						>
							<div
								style={{
									width: 200,
									height: 200,
									backgroundColor: 'rgba(255,0,0,0.5)',
									clipPath: 'circle(75px)',
								}}
							>
								{child ? <span /> : null}
							</div>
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
});

test('clips a solid panel to SVG text and a shape using inherited typography', async () => {
	await expectNativePixels({
		composition: {
			id: 'TextClip',
			width: 136,
			height: 104,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div style={{position: 'absolute', inset: 0, background: 'white'}}>
					<svg
						width="0"
						height="0"
						style={{
							position: 'absolute',
							fontFamily: 'Arial',
							fontSize: 48,
							fontWeight: 'bold',
						}}
					>
						<defs>
							<path id="title-arc" d="M66 28 Q92 8 130 28" />
							<text id="title-word">UP</text>
							<clipPath id="title-cut">
								<rect x={24} y={84} width={22} height={20} />
							</clipPath>
							<clipPath id="title-letters">
								<text x={20} y={101} fontSize={18} clipPath="url(#title-cut)">
									CUT
								</text>
								<use href="#title-word" x={8} y={24} fontSize={22} />
								<text fontSize={16}>
									<textPath href="#title-arc">NOW</textPath>
								</text>
								<text x={68} y={70} textAnchor="middle">
									GO<tspan style={{fontSize: 32}}>!</tspan>
								</text>
								<rect x={20} y={80} width={96} height={4} />
							</clipPath>
						</defs>
					</svg>
					<div
						style={{
							position: 'absolute',
							inset: 0,
							background: 'blue',
							clipPath: 'url(#title-letters)',
						}}
					/>
				</div>
			),
		},
		frame: 0,
		scale: 1,
	});
});
