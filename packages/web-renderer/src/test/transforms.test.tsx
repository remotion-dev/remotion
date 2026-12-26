import {expect, test, vi} from 'vitest';
import {page} from 'vitest/browser';
import {
	calculateTransforms,
	type TransformStyleCache,
} from '../drawing/calculate-transforms';
import {getRotatedCanvasClips} from '../drawing/draw-rotated-canvas';
import {
	hasHardImageEdges,
	supportsProjectedGroups,
} from '../drawing/has-hard-image-edges';
import {makeProjectedFill} from '../drawing/projected-fill';
import {renderFramesOnWeb, renderStillOnWeb} from '../render-still-on-web';
import {createPaintOrderTraversal} from '../walk-tree';
import {
	expectNativePixels,
	makeNativeGrid,
	expectExactPixels,
} from './expect-native-pixels';
import {accumulatedTransforms} from './fixtures/accumulated-transforms';
import '../symbol-dispose';
import {complexNestedSvg} from './fixtures/complex-nested-svg';
import {flexPositionedScaled} from './fixtures/flex-positioned-scaled';
import {fractionalCard, flattenedSolid} from './fixtures/fractional-card';
import {inside3dTransform} from './fixtures/inside-3d-transform';
import {multiLevelTransformOrigins} from './fixtures/multi-level-transform-origins';
import {nestedTranslateScale} from './fixtures/nested-translate-scale';
import {parentRotatedSvg} from './fixtures/parent-rotated-svg';
import {parentTransformOrigin} from './fixtures/parent-transform-origin';
import {pixelTransformOrigin} from './fixtures/pixel-transform-origin';
import {
	fractionalCanvasRotation,
	rotatedCanvas,
	rotatingFullFrameCanvas,
} from './fixtures/rotated-canvas';
import {selfTransformOrigin} from './fixtures/self-transform-origin';
import {simpleRotatedSvg} from './fixtures/simple-rotated-svg';
import {styleAttributeCleanupFixture} from './fixtures/style-attribute-cleanup';
import {svgExplicitDimensions} from './fixtures/svg-explicit-dimensions';
import {threeLevelTransformOrigins} from './fixtures/three-level-transform-origins';
import {
	transformPrecisionValues,
	geometric2dTransforms,
	transformGeometric2d,
} from './fixtures/transform-precision';
import {orthographic} from './fixtures/transforms/orthographic';
import {withMargin} from './fixtures/transforms/with-margin';
import {withNegativeMargin} from './fixtures/transforms/with-negative-margin';
import {unwrapped} from './fixtures/unwrapped';
import {
	captureNativeReference,
	compareNativePixels,
	countNativePixels,
} from './native-reference';
import {testImage} from './utils';

test.for([
	{
		name: 'compact',
		columns: 3,
		fixtures: [
			simpleRotatedSvg,
			parentRotatedSvg,
			selfTransformOrigin,
			parentTransformOrigin,
			accumulatedTransforms,
			rotatedCanvas,
			multiLevelTransformOrigins,
			threeLevelTransformOrigins,
			pixelTransformOrigin,
		],
	},
	{
		name: 'large',
		columns: 3,
		fixtures: [
			complexNestedSvg,
			unwrapped,
			inside3dTransform,
			orthographic,
			withMargin,
			withNegativeMargin,
		],
	},
	{
		name: 'mixed-size',
		columns: 3,
		fixtures: [
			nestedTranslateScale,
			flexPositionedScaled,
			svgExplicitDimensions,
		],
	},
])(
	'renders $name transform fixtures in one sheet',
	async ({name, columns, fixtures}) => {
		const composition = makeNativeGrid(
			{
				cases: fixtures.map((fixture) => ({composition: fixture, frame: 0})),
				columns,
			},
			'transparent',
		);
		await page.viewport(
			Math.max(1280, composition.width),
			Math.max(720, composition.height),
		);
		const blob = await (
			await renderStillOnWeb({
				licenseKey: 'free-license',
				composition,
				frame: 0,
				inputProps: {},
			})
		).blob({format: 'png'});

		await testImage({blob, testId: `transform-fixtures-${name}`});
	},
);

test('keeps solid rotations behind a flat ancestor sharp at full and half opacity', async (t) => {
	if (t.task.file.projectName !== 'chromium' || hasHardImageEdges())
		return t.skip();
	const panel = {
		id: 'flat-rotation',
		width: 256,
		height: 256,
		fps: 30,
		durationInFrames: 1,
		component: () => (
			<div style={{position: 'absolute', inset: 0, perspective: 200}}>
				<div style={{position: 'absolute', inset: 0}}>
					{[
						'rotateY(50deg)',
						'rotateX(89deg)',
						'rotateY(45deg) rotateX(-15deg)',
						'rotateX(30deg)',
					].map((transform, i) => (
						<div
							key={transform}
							style={{
								position: 'absolute',
								left: 14 + 128 * (i % 2),
								top: 14 + 128 * Math.floor(i / 2),
								width: 100,
								height: 100,
								backgroundColor: i % 2 ? 'blue' : 'red',
								opacity: i >= 2 ? 0.5 : 1,
								transform,
							}}
						/>
					))}
				</div>
			</div>
		),
	} as const;
	await page.viewport(panel.width, panel.height);
	const reference = await captureNativeReference(panel, 0, {
		omitBackground: true,
	});
	const actual = await (
		await renderStillOnWeb({
			composition: panel,
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
});

// Project the same 5 x 50 strip on either side of the inverse-scale limit.
test('matches native visibility of compressed solids', async (t) => {
	if (t.task.file.projectName !== 'chromium' || hasHardImageEdges())
		return t.skip();
	const cases = [
		{
			nested: false,
			flat: false,
			width: 1000,
			height: 100,
			transform: 'translate3d(-5px,8px,-300px) scaleX(0.015)',
		},
		{
			nested: false,
			flat: false,
			width: 3000,
			height: 100,
			transform: 'translate3d(-5px,8px,-300px) scaleX(0.005)',
		},
		{
			nested: false,
			flat: false,
			width: 100,
			height: 3000,
			transform: 'translate3d(8px,-5px,-300px) scaleY(0.005)',
		},
		// A singular 3D transform can still have a nonzero projected area.
		{
			nested: false,
			flat: true,
			width: 3000,
			height: 50,
			transform: 'rotateY(45deg) scale3d(0.005,1,0)',
		},

		{
			nested: true,
			flat: true,
			width: 3000,
			height: 50,
			transform: 'translateX(-5px) rotateY(45deg) scale3d(0.005,1,0)',
		},
		{
			nested: true,
			flat: true,
			width: 3000,
			height: 50,
			transform: 'translateX(-5px) scale3d(0.005,1,1)',
		},
	].map(({flat, nested, ...plane}, i) => {
		const composition = {
			id: 'thin-cropped-face-' + i,
			width: 64,
			height: 64,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div style={{position: 'absolute', inset: 0, backgroundColor: 'white'}}>
					<div
						style={{
							position: 'absolute',
							inset: 0,
							perspective: flat ? undefined : 300,
							perspectiveOrigin: '0 0',
							transformStyle: flat ? 'flat' : 'preserve-3d',
						}}
					>
						<div
							style={{
								position: 'absolute',
								...plane,
								backgroundColor: nested ? 'transparent' : 'blue',
								transformStyle: nested ? 'preserve-3d' : 'flat',
								transformOrigin: '0 0',
							}}
						>
							{nested ? (
								<div
									style={{
										position: 'absolute',
										inset: 0,
										background: 'blue',
										transform: 'translateZ(1px)',
									}}
								/>
							) : null}
						</div>
					</div>
				</div>
			),
		};

		return {composition, frame: 0};
	});
	// Capture one native grid, but keep each export's own 64px viewport.
	// The crop fallback depends on the plane crossing the viewport edge.
	const {innerWidth, innerHeight} = window;
	t.onTestFinished(() => page.viewport(innerWidth, innerHeight));
	const grid = makeNativeGrid({cases, columns: 3}, 'white');
	await page.viewport(grid.width, grid.height);
	const native = await captureNativeReference(grid, 0, {omitBackground: false});
	const ctx = new OffscreenCanvas(grid.width, grid.height).getContext('2d')!;
	await page.viewport(grid.cellWidth, grid.cellHeight);
	for (const [index, {composition, frame}] of cases.entries()) {
		const x = (index % grid.columns) * grid.cellWidth;
		const y = Math.floor(index / grid.columns) * grid.cellHeight;
		const result = await renderStillOnWeb({
			composition,
			frame,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		ctx.drawImage(await result.canvas(), x, y);
	}

	await expectExactPixels(grid, native, await ctx.canvas.convertToBlob());
});

// Include both shrinking and magnifying planes. A constant perspective
// divisor can still place the far edge close to a coverage threshold.
test('projects solid translateZ cards with flat and preserve-3d parents', async (t) => {
	if (t.task.file.projectName !== 'chromium' || hasHardImageEdges())
		return t.skip();
	const depths = [
		-80, -10, -20, -30, -40, -50, -60, -70, -90, -100, 10, 20, 30, 40, 50, 60,
		70, 80, 90, 100,
	];
	const cardSet = (
		transformStyle: 'flat' | 'preserve-3d',
		opacity: number,
	) => ({
		id: opacity === 1 ? 'opaque-cards' : 'translucent-cards',
		width: 450,
		height: 360,
		fps: 30,
		durationInFrames: 1,
		component: () => (
			<div
				style={{
					position: 'absolute',
					inset: 0,
					backgroundColor: 'white',
				}}
			>
				{depths.map((z, i) => (
					<div
						key={z}
						style={{
							position: 'absolute',
							left: (i % 5) * 90,
							top: Math.floor(i / 5) * 90,
							width: 90,
							height: 90,
							perspective: 300,
							transformStyle,
						}}
					>
						<div
							style={{
								position: 'absolute',
								width: 50,
								height: 50,
								left: 25,
								top: 25,
								backgroundColor: 'blue',
								opacity,
								transform: `translateZ(${z}px)`,
							}}
						/>
					</div>
				))}
			</div>
		),
	});
	const cards = (style: 'flat' | 'preserve-3d') =>
		makeNativeGrid(
			{
				columns: 2,
				cases: [
					{composition: cardSet(style, 1), frame: 0},
					{composition: cardSet(style, 0.5), frame: 0},
				],
			},
			'white',
		);
	// A single child projects to the same pixels with either parent style.
	const flat = cards('flat');
	await page.viewport(flat.width, flat.height);
	const native = await captureNativeReference(flat, 0, {omitBackground: false});
	for (const composition of [flat, cards('preserve-3d')]) {
		const actual = await (
			await renderStillOnWeb({
				composition,
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		await expectExactPixels(composition, native, actual);
	}
});

test('projects the edges of a solid child filling a transparent 3D wrapper', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	// Keep the entire projected quad, omitting empty space to its right and below.
	await page.viewport(464, 496);
	const composition = {
		...inside3dTransform,
		width: 464,
		height: 496,
		component: () => (
			<div
				style={{
					position: 'absolute',
					top: 0,
					left: 0,
					width: 1080,
					height: 1080,
					transform:
						'matrix3d(0.304437, -0.106834, 0, 0.00011, 0.135913, 0.347567, 0, 5e-05, 0, 0, 1, 0, 64, 140, 0, 1)',
					transformOrigin: '0 0',
				}}
			>
				<div
					style={{
						position: 'absolute',
						inset: 0,
						backgroundColor: 'rgb(10,17,27)',
					}}
				/>
			</div>
		),
	};
	const reference = await captureNativeReference(composition, 0, {
		omitBackground: true,
	});
	const actual = await renderStillOnWeb({
		composition,
		frame: 0,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	expect(
		(await compareNativePixels(reference, await actual.blob({format: 'png'})))
			.mismatchedPixels,
	).toBe(0);
});

test.for(['hidden', 'clipped'] as const)(
	'keeps a %s solid child transparent inside a perspective wrapper',
	async (mode, t) => {
		if (t.task.file.projectName !== 'chromium') return t.skip();
		const composition = {
			...inside3dTransform,
			width: 96,
			height: 96,
			component: () => (
				<div
					style={{
						position: 'absolute',
						inset: 0,
						transform: 'perspective(240px) rotateY(30deg)',
					}}
				>
					<div
						style={{
							position: 'absolute',
							inset: 0,
							backgroundColor: 'red',
							visibility: mode === 'hidden' ? 'hidden' : 'visible',
							clipPath: mode === 'clipped' ? 'inset(100%)' : 'none',
						}}
					/>
				</div>
			),
		};
		await page.viewport(composition.width, composition.height);
		const actual = await renderStillOnWeb({
			composition,
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		const canvas = await actual.canvas();
		expect(canvas.width).toBe(composition.width);
		expect(canvas.height).toBe(composition.height);
		const pixels = canvas
			.getContext('2d')!
			.getImageData(0, 0, canvas.width, canvas.height);
		expect(pixels.data.every((channel) => channel === 0)).toBe(true);
	},
);

// Rounded computed-style matrices lost native rotation/skew precision.
test('preserves native transform precision across cached reads', (t) => {
	if (
		typeof CSSTransformValue === 'undefined' ||
		!('computedStyleMap' in Element.prototype)
	) {
		t.skip();
		return;
	}

	for (const transform of [
		...transformPrecisionValues,
		...geometric2dTransforms,
	]) {
		const element = document.createElement('div');
		Object.assign(element.style, {
			position: 'fixed',
			left: '0px',
			top: '0px',
			width: '100px',
			height: '80px',
			transformOrigin: '0 0',
			transform,
		});
		const child = document.createElement('div');
		Object.assign(child.style, {position: 'absolute', inset: '0'});
		element.appendChild(child);
		document.body.appendChild(element);
		try {
			const value = element
				.computedStyleMap()
				.get('transform') as CSSTransformValue;
			const reference = transform.includes('%')
				? new DOMMatrix(getComputedStyle(element).transform)
				: value.toMatrix();
			const expectedIs2D = new DOMMatrix(getComputedStyle(element).transform)
				.is2D;
			const expected = Array.from(reference.toFloat64Array(), (n) =>
				n === 0 ? 0 : n,
			);
			const cache: TransformStyleCache = new WeakMap();
			for (let read = 0; read < 2; read++) {
				using plan = calculateTransforms({
					layoutTranslation: null,
					filterHandled: null,
					textMeasurement: null,
					element: child,
					rootElement: element,
					transformStyleCache: cache,
					isolated: false,
				});
				expect(
					Array.from(plan.totalMatrix.toFloat64Array(), (n) =>
						n === 0 ? 0 : n,
					),
				).toEqual(expected);
				expect(plan.totalMatrix.is2D).toBe(expectedIs2D);
				plan.totalMatrix.a = 42;
			}
		} finally {
			element.remove();
		}
	}
});

test('keeps zero-angle 3D rotations geometrically 2D under strong downscaling', async () => {
	await page.viewport(1080, 1080);
	const reference = await captureNativeReference(transformGeometric2d, 0, {
		omitBackground: false,
	});
	for (const frame of [0, 1]) {
		const blob = await (
			await renderStillOnWeb({
				licenseKey: 'free-license',
				composition: transformGeometric2d,
				frame,
				inputProps: {},
			})
		).blob({format: 'png'});
		expect((await compareNativePixels(reference, blob)).mismatchedPixels).toBe(
			0,
		);
		const bitmap = await createImageBitmap(blob);
		try {
			const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
			const context = canvas.getContext('2d')!;
			context.drawImage(bitmap, 0, 0);
			for (const x of [25, 85])
				expect(Array.from(context.getImageData(x, 25, 1, 1).data)).toEqual([
					255, 0, 0, 255,
				]);
		} finally {
			bitmap.close();
		}
	}
});

const mountStyleOwnershipSvg = () => {
	const host = document.createElement('div');
	host.innerHTML = '<svg width="100" height="80"></svg>';
	const element = host.firstElementChild as SVGSVGElement;
	document.body.appendChild(host);
	return {host, element};
};

test.for([null, ''])(
	'restores transform measurement style ownership for initial attribute %s',
	(initial) => {
		const {host, element} = mountStyleOwnershipSvg();
		if (initial !== null) {
			element.setAttribute('style', initial);
			host.setAttribute('style', initial);
		}

		const cache: TransformStyleCache = new WeakMap();
		try {
			const observations = [];
			for (let read = 0; read < 2; read++) {
				const plan = calculateTransforms({
					layoutTranslation: null,
					filterHandled: null,
					textMeasurement: null,
					element,
					rootElement: host,
					transformStyleCache: cache,
					isolated: false,
				});
				plan[Symbol.dispose]();
				observations.push([
					element.getAttribute('style'),
					host.getAttribute('style'),
				]);
			}

			expect(observations).toEqual([
				[initial, initial],
				[initial, initial],
			]);
		} finally {
			host.remove();
		}
	},
);

test('restores transform measurement style ownership including priorities', () => {
	const {host, element} = mountStyleOwnershipSvg();
	const properties = [
		'transition-property',
		'transition-duration',
		'transition-timing-function',
		'transition-delay',
		'transition-behavior',
		'transform',
		'scale',
		'rotate',
	];
	element.style.setProperty('transition-property', 'transform', 'important');
	element.style.setProperty('transition-duration', '1s');
	element.style.setProperty('transition-delay', '.2s', 'important');
	element.style.setProperty('transform', 'translateX(2px)', 'important');
	element.style.setProperty('scale', '1.25', 'important');
	element.style.setProperty('rotate', '5deg', 'important');
	const before = properties.map((property) => [
		element.style.getPropertyValue(property),
		element.style.getPropertyPriority(property),
	]);
	try {
		const plan = calculateTransforms({
			layoutTranslation: null,
			filterHandled: null,
			textMeasurement: null,
			element,
			rootElement: host,
			transformStyleCache: new WeakMap(),
			isolated: false,
		});
		plan[Symbol.dispose]();
		expect(
			properties.map((property) => [
				element.style.getPropertyValue(property),
				element.style.getPropertyPriority(property),
			]),
		).toEqual(before);
	} finally {
		host.remove();
	}
});

for (const {name, transition, priority} of [
	{name: 'whole-value', transition: 'var(--transition)', priority: ''},
	{
		name: 'whole-value-important',
		transition: 'var(--transition)',
		priority: 'important',
	},
	{
		name: 'duration-value',
		transition: 'opacity var(--duration) ease',
		priority: '',
	},
	{
		name: 'duration-value-important',
		transition: 'opacity var(--duration) ease',
		priority: 'important',
	},
]) {
	test(`restores variable transition shorthand ${name} after measurement`, () => {
		const {host, element} = mountStyleOwnershipSvg();
		const cache: TransformStyleCache = new WeakMap();
		const observations = [];
		const expected = [];
		try {
			for (const target of [element, host]) {
				target.style.setProperty('--transition', 'opacity 2s linear');
				target.style.setProperty('--duration', '2s');
				target.style.setProperty('transition', transition, priority);
			}

			const originals = [element, host].map((target) => [
				target.style.getPropertyValue('transition'),
				target.style.getPropertyPriority('transition'),
			]);
			for (let read = 0; read < 2; read++) {
				const plan = calculateTransforms({
					layoutTranslation: null,
					filterHandled: null,
					textMeasurement: null,
					element,
					rootElement: host,
					transformStyleCache: cache,
					isolated: false,
				});
				element.style.setProperty('--duration', '3s', 'important');
				plan[Symbol.dispose]();
				observations.push([
					[element, host].map((target) => [
						target.style.getPropertyValue('transition'),
						target.style.getPropertyPriority('transition'),
					]),
					element.style.getPropertyValue('--duration'),
					element.style.getPropertyPriority('--duration'),
				]);
				expected.push([originals, '3s', 'important']);
			}

			expect(observations).toEqual(expected);
		} finally {
			host.remove();
		}
	});
}

test('restores transform measurement style ownership without erasing unrelated authored updates', () => {
	const {host, element} = mountStyleOwnershipSvg();
	try {
		const plan = calculateTransforms({
			layoutTranslation: null,
			filterHandled: null,
			textMeasurement: null,
			element,
			rootElement: host,
			transformStyleCache: new WeakMap(),
			isolated: false,
		});
		element.style.setProperty('color', 'rgb(1, 2, 3)', 'important');
		element.style.setProperty('--authored-update', 'kept', 'important');
		plan[Symbol.dispose]();
		expect(element.style.getPropertyValue('color')).toBe('rgb(1, 2, 3)');
		expect(element.style.getPropertyPriority('color')).toBe('important');
		expect(element.style.getPropertyValue('--authored-update')).toBe('kept');
		expect(element.style.getPropertyPriority('--authored-update')).toBe(
			'important',
		);
		expect(element.hasAttribute('style')).toBe(true);
	} finally {
		host.remove();
	}
});

test('preserves following-sibling paint after zero-size SVG transform cleanup', async () => {
	const fixture = styleAttributeCleanupFixture(false);
	const frames = await renderFramesOnWeb({
		composition: fixture,
		frames: [0, 1],
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const differences = [];
	for (const frame of [0, 1]) {
		const native = await captureNativeReference(fixture, frame, {
			omitBackground: false,
		});
		const batch = await frames[frame].blob({format: 'png'});
		const fresh = await (
			await renderStillOnWeb({
				composition: fixture,
				frame,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		const literal = await (
			await renderStillOnWeb({
				composition: styleAttributeCleanupFixture(true),
				frame,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		differences.push(
			(await compareNativePixels(native, batch)).mismatchedPixels,
			(await compareNativePixels(literal, batch)).mismatchedPixels,
			(await compareNativePixels(fresh, batch)).mismatchedPixels,
		);
	}

	expect(differences).toEqual([0, 0, 0, 0, 0, 0]);
});

for (const mixed of [false, true, 'important'])
	test(`restores offset shorthand after two measurements, mixed priority=${mixed}`, (t) => {
		const parent = document.createElement('div');
		parent.style.cssText =
			'position:absolute;left:0;top:0;width:200px;height:120px;--motion:path("M 100 60 V 160") 25px auto;offset:var(--motion)' +
			(mixed === 'important'
				? ' !important;offset-distance:35px !important'
				: mixed
					? ';offset-distance:25px !important'
					: ' !important');
		const child = document.createElement('div');
		child.style.cssText = 'width:200px;height:120px';
		parent.appendChild(child);
		document.body.appendChild(parent);
		t.onTestFinished(() => parent.remove());
		if (
			getComputedStyle(parent).offsetPath === 'none' ||
			!getComputedStyle(parent).offsetPath
		) {
			t.skip();
			return;
		}

		const path = getComputedStyle(parent).offsetPath;
		const cache: TransformStyleCache = new WeakMap();
		const before = parent.getBoundingClientRect().toJSON();
		for (let i = 0; i < 2; i++) {
			{
				using plan = calculateTransforms({
					layoutTranslation: null,
					filterHandled: null,
					textMeasurement: null,
					element: child,
					rootElement: parent,
					transformStyleCache: cache,
					isolated: false,
				});
				if (
					mixed === 'important' &&
					getComputedStyle(parent).offsetPath !== 'none'
				) {
					expect(plan.dimensions.width).toBe(before.width);
					expect(plan.dimensions.height).toBe(before.height);
					expect(plan.totalMatrix.isIdentity).toBe(true);
				} else {
					expect(plan.dimensions.width).toBe(200);
					expect(plan.dimensions.height).toBe(120);
					expect(plan.totalMatrix.b).toBe(1);
				}
			}

			expect(parent.getAnimations()).toHaveLength(0);
			expect(getComputedStyle(parent).offsetPath).toBe(path);
			if (mixed) {
				expect(parent.style.getPropertyValue('offset-distance')).toBe(
					mixed === 'important' ? '35px' : '25px',
				);
				expect(parent.style.getPropertyPriority('offset-distance')).toBe(
					'important',
				);
			} else {
				expect(parent.style.getPropertyValue('offset')).toBe('var(--motion)');
				expect(parent.style.getPropertyPriority('offset')).toBe('important');
			}

			expect(parent.getBoundingClientRect().toJSON()).toEqual(before);
		}

		parent.style.setProperty('--motion', 'path("M 100 60 H 200") 25px auto');
		expect(getComputedStyle(parent).offsetPath).not.toBe(path);
		expect(getComputedStyle(parent).offsetPath).not.toBe('none');
	});

test('a motion path on display contents leaves fractional projected geometry unchanged', (t) => {
	const root = document.createElement('div');
	root.style.cssText = 'position:fixed;inset:0;perspective:400px';
	const wrapper = document.createElement('div');
	wrapper.style.display = 'contents';
	const card = document.createElement('div');
	card.style.cssText =
		'position:absolute;left:140.5px;top:120.125px;width:200.125px;height:120.5px;transform:rotateY(45deg)';
	wrapper.append(card);
	root.append(wrapper);
	document.body.append(root);
	t.onTestFinished(() => root.remove());
	const read = () => {
		using plan = calculateTransforms({
			layoutTranslation: null,
			filterHandled: null,
			textMeasurement: null,
			element: card,
			rootElement: root,
			transformStyleCache: new WeakMap(),
			isolated: false,
		});
		const {dimensions, matrix} = plan.getProjectedFillGeometry(null);
		return [dimensions.toJSON(), matrix.toJSON()];
	};

	const before = read();
	wrapper.style.offsetPath = 'path("M 10 10 L 100 20")';
	expect(read()).toEqual(before);
});

test('fractional scroll displacement is retained in projected bounds', (t) => {
	const root = document.createElement('div');
	root.style.cssText = 'position:fixed;inset:0;perspective:500px;overflow:auto';
	const card = document.createElement('div');
	card.style.cssText =
		'position:absolute;top:120px;left:40px;width:80px;height:40px;transform:rotateY(30deg);background:red';
	root.append(card);
	document.body.append(root);
	t.onTestFinished(() => root.remove());
	// Model a compositor exposing a half-pixel scroll on a 1x test display.
	Object.defineProperty(root, 'scrollTop', {value: 0.5});
	const bounds = card.getBoundingClientRect.bind(card);
	card.getBoundingClientRect = () => {
		const r = bounds();
		return new DOMRect(r.left, r.top - root.scrollTop, r.width, r.height);
	};

	using plan = calculateTransforms({
		layoutTranslation: null,
		filterHandled: null,
		textMeasurement: null,
		element: card,
		rootElement: root,
		transformStyleCache: new WeakMap(),
		isolated: false,
	});
	expect(plan.getProjectedFillGeometry(null).dimensions.top).toBe(119.5);
});

test('intersecting solid cards split at the painted axis', (t) => {
	if (!supportsProjectedGroups(navigator.userAgent)) {
		t.skip();
		return;
	}

	const root = document.createElement('div');
	root.style.cssText =
		'position:fixed;left:0;top:0;width:480px;height:360px;perspective:500px';
	const group = document.createElement('div');
	group.style.cssText =
		'position:absolute;inset:0;transform-style:preserve-3d;transform:scale(4)';
	for (const angle of [30, -30]) {
		const card = document.createElement('div');
		card.style.cssText =
			'position:absolute;top:160px;left:200.625px;width:80px;height:40px;background:red;transform:rotateY(' +
			angle +
			'deg)';
		group.append(card);
	}

	root.append(group);
	document.body.append(root);
	t.onTestFinished(() => root.remove());
	const getSplits = () => {
		const traversal = createPaintOrderTraversal({
			projectedOrigin: null,
			interleavedGroups: new WeakSet(),
			visibility: Object.assign(new WeakMap<Element, string>(), {
				backgrounds: new WeakMap(),
				svgInstances: null,
				visibleInstances: null,
				useVariables: new WeakMap(),
			}),
			treeWalker: document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT),
			parentRect: root.getBoundingClientRect(),
			rootElement: root,
			acceptNode: () => NodeFilter.FILTER_ACCEPT,
			onlyBackgroundClipText: false,
			transformStyleCache: new WeakMap(),
			isolatedElements: new WeakSet(),
		});
		const splits: number[] = [];
		while (traversal.nextNode()) {
			for (const line of traversal.takeEnteredPlane()?.clip ?? [])
				splits.push(line.from[0], line.to[0]);
		}

		return splits;
	};

	const snapped = getSplits();
	expect(snapped.length).toBeGreaterThan(0);
	for (const x of snapped) expect(x).toBeCloseTo(244, 4);
	// With one edge behind the camera the texture pass uses unsnapped geometry.
	root.style.perspective = '20px';
	root.style.width = '160px';
	root.style.height = '120px';
	group.style.transform = 'none';
	const [tilted, flat] = Array.from(group.children) as HTMLElement[];
	tilted.style.cssText =
		'position:absolute;left:20.5px;top:30px;width:100px;height:60px;background:red;opacity:0.5;transform:rotateY(30deg)';
	flat.style.cssText =
		'position:absolute;inset:0;background:blue;transform:translateZ(0)';
	const clipped = getSplits();
	expect(clipped.length).toBeGreaterThan(0);
	for (const x of clipped) expect(x).toBeCloseTo(70.5, 4);
});

test('keeps nested motion in measured bounds when an important parent path survives reset', (t) => {
	const parent = document.createElement('div');
	parent.style.cssText =
		'position:fixed;left:0;top:0;width:200px;height:120px;--motion:path("M 100 60 V 160") 25px auto;offset:var(--motion) !important;offset-distance:35px !important';
	const child = document.createElement('div');
	child.style.cssText =
		'width:80px;height:40px;offset:path("M 40 20 V 120") 15px auto;background:red';
	parent.append(child);
	document.body.append(parent);
	t.onTestFinished(() => parent.remove());
	if (
		!getComputedStyle(parent).offsetPath ||
		getComputedStyle(parent).offsetPath === 'none'
	) {
		t.skip();
		return;
	}

	const before = child.getBoundingClientRect().toJSON();
	const path = getComputedStyle(child).offsetPath;
	const transformStyleCache: TransformStyleCache = new WeakMap();
	for (let i = 0; i < 2; i++) {
		{
			using plan = calculateTransforms({
				layoutTranslation: null,
				filterHandled: null,
				textMeasurement: null,
				element: child,
				rootElement: parent,
				transformStyleCache,
				isolated: false,
			});
			if (getComputedStyle(parent).offsetPath !== 'none') {
				expect(plan.dimensions.toJSON()).toEqual(before);
				expect(plan.totalMatrix.isIdentity).toBe(true);
			} else {
				expect(plan.totalMatrix.a).toBeCloseTo(-1);
			}
		}

		expect(child.getBoundingClientRect().toJSON()).toEqual(before);
		expect(getComputedStyle(child).offsetPath).toBe(path);
		expect(parent.getAnimations()).toHaveLength(0);
	}
});

test('rotates the snapped canvas and its pivot together across fractional offsets', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	await expectNativePixels({
		columns: 3,
		cases: Array.from(
			{length: fractionalCanvasRotation.durationInFrames},
			(_, frame) => ({composition: fractionalCanvasRotation, frame}),
		),
	});
});

test('preserves pixel-center coverage on rotated full-frame canvases', async (t) => {
	if (t.task.file.projectName !== 'chromium' || hasHardImageEdges()) {
		t.skip();
		return;
	}

	const composition = rotatingFullFrameCanvas;
	// Frame 3 also exercises a separate 30-degree texture interpolation difference.
	// Render together to reuse the same source for the opaque, empty and
	// translucent frames, then vary both source dimensions and each axis alone.
	// Keep the 6x canvas at the viewport origin. Moving it to the third
	// row changes Chromium's interpolation by a few pixels.
	const groups = [
		[0, 1, 2, 4, 5, 6],
		[7, 8, 9],
	];
	const frames = groups.flat();
	const outputs = await renderFramesOnWeb({
		composition,
		frames,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const {innerWidth, innerHeight} = window;
	t.onTestFinished(() => page.viewport(innerWidth, innerHeight));
	for (const group of groups) {
		const grid = makeNativeGrid(
			{
				columns: 3,
				cases: group.map((frame) => ({composition, frame})),
			},
			'white',
		);
		await page.viewport(grid.width, grid.height);
		const reference = await captureNativeReference(grid, 0, {
			omitBackground: false,
		});
		const ctx = new OffscreenCanvas(grid.width, grid.height).getContext('2d')!;
		for (const [index, frame] of group.entries()) {
			ctx.drawImage(
				await outputs[frames.indexOf(frame)].canvas(),
				(index % grid.columns) * grid.cellWidth,
				Math.floor(index / grid.columns) * grid.cellHeight,
			);
		}

		await expectExactPixels(grid, reference, await ctx.canvas.convertToBlob());
	}
});

// Exercise the scan conversion even on software renderers. A missing span
// leaves alpha at zero and overlapping spans raise it above half opacity.
test('rotated canvas clips paint each covered pixel exactly once', () => {
	const canvas = document.createElement('canvas');
	canvas.width = 320;
	canvas.height = 180;
	const {width, height} = canvas;
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = 'rgba(0,0,0,0.5)';
	for (const angle of [4, -4, 8]) {
		const matrix = new DOMMatrix()
			.translate(160, 90)
			.rotate(angle)
			.translate(-160, -90);
		const paths = getRotatedCanvasClips(canvas, matrix);
		expect(getRotatedCanvasClips(canvas, matrix)).toBe(paths);
		ctx.clearRect(0, 0, width, height);
		for (const path of paths) ctx.fill(path);
		const pixels = ctx.getImageData(0, 0, width, height).data;
		const corners = [
			[0, 0],
			[width, 0],
			[width, height],
			[0, height],
		].map(([x, y]) => {
			const p = matrix.transformPoint({x, y});
			return [Math.round(p.x * 256), Math.round(p.y * 256)];
		});
		let wrong = 0;
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) {
				// Test the center directly against the four oriented sides.
				const inside = corners.every(([u, v], i) => {
					const [nextU, nextV] = corners[(i + 1) % 4];
					return (
						(nextU - u) * (256 * y + 128 - v) >=
						(nextV - v) * (256 * x + 128 - u)
					);
				});
				if (pixels[(y * width + x) * 4 + 3] !== (inside ? 128 : 0)) wrong++;
			}
		}

		expect(wrong).toBe(0);
	}
});

test.for([
	{zoom: 2, transform: 'rotate(90deg)', origin: '50% 50%'},
	{zoom: 1.5, transform: 'scale(1.5,1)', origin: '20px 10px'},
	{zoom: 0.5, transform: 'rotate(180deg)', origin: '40% 60%'},
	{zoom: 2, transform: 'translate(20px, 10px)', origin: '0px 0px'},
	{zoom: 1.5, transform: 'translateX(calc(50% + 10px))', origin: '0px 0px'},
	{zoom: 0.5, transform: 'rotate(90deg) translateX(20px)', origin: '50% 50%'},
])(
	'resolves the transform origin in layout pixels at CSS zoom $zoom',
	({zoom, transform, origin}, t) => {
		const root = document.createElement('div');
		root.style.cssText = 'position:fixed;inset:0';
		const wrapper = document.createElement('div');
		wrapper.style.zoom = String(zoom);
		const card = document.createElement('div');
		card.style.cssText =
			'position:relative;width:80px;height:60px;left:100px;top:100px';
		card.style.transform = transform;
		card.style.transformOrigin = origin;
		wrapper.append(card);
		root.append(wrapper);
		document.body.append(root);
		t.onTestFinished(() => root.remove());
		const native = card.getBoundingClientRect();
		using plan = calculateTransforms({
			layoutTranslation: null,
			filterHandled: null,
			element: card,
			rootElement: root,
			transformStyleCache: new WeakMap(),
			textMeasurement: null,
			isolated: false,
		});
		const {left, top, right, bottom} = plan.dimensions;
		const points = [
			[left, top],
			[right, top],
			[left, bottom],
			[right, bottom],
		].map(([x, y]) => plan.totalMatrix.transformPoint({x, y}));
		expect(Math.min(...points.map((p) => p.x))).toBe(native.left);
		expect(Math.min(...points.map((p) => p.y))).toBe(native.top);
		expect(Math.max(...points.map((p) => p.x))).toBe(native.right);
		expect(Math.max(...points.map((p) => p.y))).toBe(native.bottom);
	},
);

test('matches explicitly doubled boxes when transforming at 2× CSS zoom', async () => {
	const render = async (zoom: number) => {
		const unit = 2 / zoom;
		const component = () => (
			<div style={{width: 560, height: 300, backgroundColor: 'white'}}>
				{['rotate(90deg)', 'scale(1.5, 1)', 'rotate(180deg)'].map(
					(transform, i) => (
						<div
							key={transform}
							style={{
								position: 'absolute',
								top: 0,
								left: 10 + i * 180,
								width: 180,
								height: 300,
							}}
						>
							<div
								style={{
									zoom,
									position: 'absolute',
									left: 20 * unit,
									top: 45 * unit,
									width: 50 * unit,
									height: 60 * unit,
									backgroundColor: '#245bff',
									transform,
									transformOrigin: i === 2 ? '40% 60%' : '50% 50%',
								}}
							>
								<div
									style={{
										width: 20 * unit,
										height: 40 * unit,
										backgroundColor: '#ffac36',
									}}
								/>
							</div>
						</div>
					),
				)}
			</div>
		);
		const still = await renderStillOnWeb({
			composition: {
				id: 'zoomed-origins',
				width: 560,
				height: 300,
				durationInFrames: 1,
				fps: 30,
				component,
			},
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		return still.blob({format: 'png'});
	};

	expect(
		(await compareNativePixels(await render(1), await render(2)))
			.mismatchedPixels,
	).toBe(0);
});

test.for(['translate', 'transform'] as const)(
	'combines zoomed perspective with %s depth',
	async (property) => {
		const render = async (zoom: number) => {
			const unit = 2 / zoom;
			const component = () => (
				<div
					style={{
						width: 200 * unit,
						height: 200 * unit,
						zoom,
						perspective: 500 * unit,
					}}
				>
					<div
						style={{
							position: 'absolute',
							left: 60 * unit,
							top: 60 * unit,
							width: 80 * unit,
							height: 80 * unit,
							backgroundColor: 'red',
							...(property === 'translate'
								? {translate: '0px 0px ' + 100 * unit + 'px'}
								: {
										transform:
											'translateX(calc(25% + ' +
											10 * unit +
											'px)) translateZ(' +
											100 * unit +
											'px)',
									}),
						}}
					/>
				</div>
			);
			const still = await renderStillOnWeb({
				composition: {
					id: 'zoomed-depth',
					width: 400,
					height: 400,
					durationInFrames: 1,
					fps: 30,
					component,
				},
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			});
			return still.blob({format: 'png'});
		};

		// Both zoom levels can share a sampling defect. Check each against
		// the projected bounds as well as comparing the two exports.
		const unzoomed = await render(1);
		const zoomed = await render(2);
		expect((await compareNativePixels(unzoomed, zoomed)).mismatchedPixels).toBe(
			0,
		);
		// Perspective scales by 1000 / (1000 - 200) around (200, 200).
		// The transform list also shifts the face by 60 * 1.25 pixels.
		const expected = new OffscreenCanvas(400, 400);
		const ctx = expected.getContext('2d')!;
		ctx.fillStyle = 'red';
		ctx.fillRect(property === 'translate' ? 100 : 175, 100, 200, 200);
		const square = await expected.convertToBlob();
		for (const frame of [unzoomed, zoomed]) {
			const {mismatchedPixels, evidence} = await compareNativePixels(
				square,
				frame,
			);
			expect(mismatchedPixels, evidence ?? property).toBe(0);
		}
	},
);

for (const priority of ['', '!important', 'sheet'])
	for (const override of [
		'property: transform',
		'duration: 3s',
		'delay: 0.25s',
		'timing-function: ease-in',
	]) {
		test(`preserves variable transitions with an individual ${override} override ${priority}`, async () => {
			const {host, element} = mountStyleOwnershipSvg();
			const cache: TransformStyleCache = new WeakMap();
			const targets = [host, element];
			if (priority === 'sheet') {
				const rule = document.createElement('style');
				rule.textContent =
					'.important-transform { transform: translateX(5px) !important }';
				host.append(rule);
				for (const target of targets)
					target.classList.add('important-transform');
			}

			const events: string[] = [];
			host.addEventListener('transitionrun', (event) =>
				events.push(event.propertyName),
			);
			const sheets = [...document.adoptedStyleSheets];
			const snapshot = () =>
				targets.map((target) => {
					const style = getComputedStyle(target);
					return [
						style.transitionProperty,
						style.transitionDuration,
						style.transitionDelay,
						style.transitionTimingFunction,
						style.transform,
						target.style.getPropertyPriority('transform'),
						target.style.getPropertyPriority(
							'transition-' + override.split(':')[0],
						),
					];
				});
			try {
				for (const target of targets)
					target.style.cssText = `${priority === 'sheet' ? '' : 'transform:translateX(5px) !important;'} --motion: transform 2s linear; transition:var(--motion) ${priority === 'sheet' ? '!important' : priority}; transition-${override} !important`;
				for (let read = 0; read < 2; read++) {
					const before = snapshot();
					const plan = calculateTransforms({
						layoutTranslation: null,
						element,
						rootElement: host,
						transformStyleCache: cache,
						filterHandled: null,
						isolated: false,
						textMeasurement: null,
					});
					try {
						element.style.setProperty('--unrelated', 'blue', 'important');
						for (const target of targets)
							expect(
								target
									.getAnimations()
									.filter((animation) => animation instanceof CSSTransition),
							).toHaveLength(0);
					} finally {
						plan[Symbol.dispose]();
					}

					expect(snapshot()).toEqual(before);
					expect(element.style.getPropertyValue('--unrelated').trim()).toBe(
						'blue',
					);
					for (const target of targets) {
						expect(target.getAnimations()).toHaveLength(0);
						target.style.setProperty('--motion', 'opacity 4s ease-out');
					}
				}

				await new Promise<void>((resolve) =>
					requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
				);
				expect(events).toEqual([]);
				expect([...document.adoptedStyleSheets]).toEqual(sheets);
				expect(getComputedStyle(element).transitionDuration).toBe(
					override.startsWith('duration') ? '3s' : '4s',
				);
			} finally {
				host.remove();
			}
		});
	}

for (const scenario of [
	'path',
	'path-all',
	'path-sheet',
	'path-rule',
	'path-distance',
	'translate-inline',
	'translate-inline-z',
	'path-identity',
	'filter',
	'filter-sheet',
	'property-rule',
	'scale',
	'rotate',
	'translate-z',
] as const) {
	test(`neutralizes ${scenario} with a partially overridden transition`, async (t) => {
		const host = document.createElement('div');
		const el = document.createElement('div');
		const sheet = document.createElement('style');
		host.append(sheet, el);
		document.body.append(host);
		t.onTestFinished(() => host.remove());
		el.id = 'motion-probe';
		const cascade = scenario === 'property-rule';
		sheet.textContent =
			'#motion-probe {' +
			{
				path: '',
				'path-all': '',
				'path-identity': 'transform: translateX(0px) !important;',
				'path-distance': 'offset-distance:80px!important;',
				'path-rule': 'offset-path:path("M 0 0 V 100") !important;',
				'translate-inline': 'translate:100px !important;',
				'translate-inline-z': 'translate:100px !important;',
				'path-sheet': 'transform: translateX(5px) !important;',
				filter: 'filter:opacity(0.5);',
				'filter-sheet': 'filter:opacity(0.5) !important;',
				'property-rule': 'transition-property:transform !important;',
				scale: 'scale:2 !important;',
				rotate: 'rotate:90deg !important;',
				'translate-z': 'translate:0px 0px 15px !important;',
			}[scenario] +
			'}';
		el.style.cssText = `width:80px;height:40px;transform:translateX(6px);--t:${scenario === 'path' ? 'opacity' : 'all'} 2s;transition:var(--t) ${cascade ? '' : '!important'};transition-timing-function:linear!important`;
		if (scenario.startsWith('translate-inline'))
			el.style.setProperty(
				'translate',
				scenario === 'translate-inline' ? '5px' : '5px 0px 10px',
				'important',
			);
		if (scenario.startsWith('filter'))
			el.style.backgroundImage =
				'linear-gradient(red,red),linear-gradient(blue,blue)';
		if (scenario.startsWith('path')) {
			if (scenario !== 'path-rule') el.style.offsetPath = 'path("M 0 0 V 100")';
			el.style.offsetDistance = '20px';
			if (scenario === 'path-distance') {
				el.style.setProperty('--motion', 'path("M 0 0 V 100") 20px auto');
				el.style.setProperty('offset', 'var(--motion)', 'important');
			}

			if (
				!getComputedStyle(el).offsetPath ||
				getComputedStyle(el).offsetPath === 'none'
			)
				return t.skip();
		}

		const state = () =>
			[
				'transform',
				'offset-path',
				'filter',
				'scale',
				'rotate',
				'translate',
				'transition-property',
			].map((key) => [
				el.style.getPropertyValue(key),
				el.style.getPropertyPriority(key),
				getComputedStyle(el).getPropertyValue(key),
			]);
		const original = state();
		const events: string[] = [];
		el.addEventListener('transitionrun', (event) =>
			events.push(event.propertyName),
		);
		const cache: TransformStyleCache = new WeakMap();
		for (let pass = 0; pass < 2; pass++) {
			{
				using plan = calculateTransforms({
					layoutTranslation: null,
					element: el,
					rootElement: host,
					filterHandled: null,
					isolated: false,
					textMeasurement: null,
					transformStyleCache: cache,
				});
				expect([plan.dimensions.width, plan.dimensions.height]).toEqual([
					80, 40,
				]);
				expect(new DOMMatrix(getComputedStyle(el).transform).isIdentity).toBe(
					true,
				);
				if (scenario.startsWith('filter')) {
					expect(plan.precompositing.needsFilterPrecompositing).toBe(
						'opacity(0.5)',
					);
					expect(getComputedStyle(el).filter).toBe('opacity(1)');
				}

				if (scenario.startsWith('translate-inline'))
					expect(getComputedStyle(el).translate).toBe('5px');
				if (scenario === 'translate-z')
					expect(
						parseFloat(getComputedStyle(el).translate.split(' ')[2] ?? '0'),
					).toBe(0);
				if (scenario.startsWith('path')) expect(plan.totalMatrix.b).toBe(1);
				if (scenario === 'path-distance')
					expect(getComputedStyle(el).offsetDistance).toBe('20px');
			}

			expect(state()).toEqual(original);
			expect(el.getAnimations()).toHaveLength(0);
		}

		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
		);
		expect(events).toEqual([]);
	});
}

test.for(['duration', 'delay'])(
	'neutralizes an active filter while overriding transition %s',
	async (mode, t) => {
		const host = document.createElement('div');
		const el = document.createElement('div');
		host.append(el);
		document.body.append(host);
		t.onTestFinished(() => host.remove());
		el.style.cssText = `width:80px;height:40px;background-image:linear-gradient(red,red),linear-gradient(blue,blue);filter:opacity(0);--t:filter 3s linear;transition:var(--t)!important;transition-${mode}:${mode === 'duration' ? '3s' : '0s'}!important`;
		expect(getComputedStyle(el).filter).toBe('opacity(0)');
		el.style.filter = 'opacity(1)';
		const transition = el
			.getAnimations()
			.find((a) => a instanceof CSSTransition)!;
		transition.pause();
		transition.currentTime = 1500;
		await transition.ready;
		const before = getComputedStyle(el).filter;
		const finished: string[] = [];
		el.addEventListener('transitionend', (event) =>
			finished.push(event.propertyName),
		);
		expect(before).toBe('opacity(0.5)');
		{
			using plan = calculateTransforms({
				layoutTranslation: null,
				element: el,
				rootElement: host,
				filterHandled: null,
				isolated: false,
				textMeasurement: null,
				transformStyleCache: new WeakMap(),
			});
			await new Promise<void>((resolve) =>
				requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
			);
			expect(plan.precompositing.needsFilterPrecompositing).toBe(before);
			expect(getComputedStyle(el).filter).toBe('opacity(1)');
		}

		expect(getComputedStyle(el).filter).toBe(before);
		expect(el.getAnimations()).toContain(transition);
		expect(transition.currentTime).toBe(1500);
		expect(finished).toEqual([]);
		transition.currentTime = 750;
		expect(getComputedStyle(el).filter).toBe('opacity(0.25)');
	},
);

test.for(['sample', 'priority', 'rotated'])(
	'preserves transform transition %s during measurement',
	async (mode, t) => {
		const host = document.createElement('div');
		const el = document.createElement('div');
		const sheet = document.createElement('style');
		host.append(sheet, el);
		document.body.append(host);
		t.onTestFinished(() => host.remove());
		el.id = 'transition-probe';
		const active = mode === 'sample';
		if (mode === 'priority')
			sheet.textContent =
				'#transition-probe { transform:translateX(100px)!important }';
		el.style.cssText =
			'width:80px;height:40px;transform-origin:0 0;--t:transform 2s linear;transition:var(--t)!important;' +
			(active
				? 'transition-duration:2s!important;transform:translateX(100px)'
				: 'transition-timing-function:linear!important;transform:translateX(5px)!important');
		if (mode === 'rotated')
			el.style.setProperty(
				'transform',
				'translateX(5px) rotate(90deg)',
				'important',
			);
		let transition: CSSTransition | undefined;
		if (active) {
			expect(new DOMMatrix(getComputedStyle(el).transform).e).toBe(100);
			el.style.transform = 'translateX(0px)';
			transition = el.getAnimations().find((a) => a instanceof CSSTransition)!;
			transition.pause();
			transition.currentTime = 1000;
			await transition.ready;
			// Let the authored transitionrun fire before watching for measurement events.
			await new Promise<void>((resolve) =>
				requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
			);
		}

		const events: string[] = [];
		el.addEventListener('transitionrun', (e) => events.push(e.propertyName));
		const expected = active ? 50 : 5;
		expect(new DOMMatrix(getComputedStyle(el).transform).e).toBe(expected);
		const {left} = host.getBoundingClientRect();
		{
			using plan = calculateTransforms({
				layoutTranslation: null,
				element: el,
				rootElement: host,
				filterHandled: null,
				isolated: false,
				textMeasurement: null,
				transformStyleCache: new WeakMap(),
			});
			expect([plan.dimensions.width, plan.dimensions.height]).toEqual([80, 40]);
			expect(plan.dimensions.left).toBe(left);
			expect(plan.totalMatrix.e).toBe(expected);
		}

		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
		);
		expect(events).toEqual([]);
		expect(new DOMMatrix(getComputedStyle(el).transform).e).toBe(expected);
		if (transition) {
			expect(el.getAnimations()).toContain(transition);
			transition.currentTime = 500;
			expect(new DOMMatrix(getComputedStyle(el).transform).e).toBe(75);
		} else expect(el.style.getPropertyPriority('transform')).toBe('important');
	},
);

test.for(['clip-path', 'inherit'])(
	'avoids transition probe side effects for %s',
	async (mode, t) => {
		const host = document.createElement('div');
		const parent = document.createElement('div');
		const el = document.createElement('div');
		host.append(parent);
		parent.append(el);
		document.body.append(host);
		t.onTestFinished(() => host.remove());
		const clip = mode === 'clip-path';
		const target = clip ? el : parent;
		target.style.cssText =
			(clip
				? 'clip-path: inset(0 round 10px);--t: clip-path 2s allow-discrete;'
				: 'transform:translateX(5px)!important;--t: transform 2s;') +
			'transition:var(--t)!important;transition-timing-function:linear!important';
		el.style.width = '80px';
		el.style.height = '40px';
		if (!clip) el.style.translate = 'inherit';
		const {left} = host.getBoundingClientRect();
		const events: string[] = [];
		host.addEventListener('transitionrun', (e) => events.push(e.propertyName));
		const before = el.getBoundingClientRect().left;
		{
			using plan = calculateTransforms({
				layoutTranslation: null,
				element: el,
				rootElement: host,
				filterHandled: null,
				isolated: false,
				textMeasurement: null,
				transformStyleCache: new WeakMap(),
			});
			expect(plan.dimensions.left).toBe(left);
			expect(plan.totalMatrix.e).toBe(clip ? 0 : 5);
			if (clip) expect(getComputedStyle(el).clipPath).toBe('none');
		}

		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
		);
		expect(el.getBoundingClientRect().left).toBe(before);
		expect(events).toEqual([]);
	},
);
test('keeps pseudo-element transition samples during host measurement', async (t) => {
	const host = document.createElement('div');
	const el = document.createElement('div');
	const sheet = document.createElement('style');
	sheet.textContent = `
 #pseudo-probe::before {content: ""; display:block; transform:translateX(0px); transition:transform 2s linear}
 #pseudo-probe.moved::before {transform:translateX(100px)}
 `;
	el.id = 'pseudo-probe';
	el.style.cssText =
		'width:80px;height:40px;transform:translateX(5px);transition:transform 2s linear';
	host.append(sheet, el);
	document.body.append(host);
	t.onTestFinished(() => host.remove());
	const position = () =>
		new DOMMatrix(getComputedStyle(el, '::before').transform).e;
	expect(position()).toBe(0);
	el.className = 'moved';
	const transition = el
		.getAnimations({subtree: true})
		.find((a) => a instanceof CSSTransition)!;
	transition.pause();
	transition.currentTime = 1000;
	await transition.ready;
	expect(position()).toBe(50);
	// Include the pseudo transition even in engines that only list it for subtree queries.
	const animations = el.getAnimations.bind(el);
	el.getAnimations = () => animations({subtree: true});
	{
		using plan = calculateTransforms({
			layoutTranslation: null,
			element: el,
			rootElement: host,
			filterHandled: null,
			isolated: false,
			textMeasurement: null,
			transformStyleCache: new WeakMap(),
		});
		expect(plan.totalMatrix.e).toBe(5);
		expect(position()).toBe(50);
	}

	transition.currentTime = 500;
	expect(position()).toBe(25);
});

test('measures the active offset-path when restoring a variable offset shorthand', async (t) => {
	if (!CSS.supports('transition-behavior', 'allow-discrete')) return t.skip();
	const host = document.createElement('div');
	const el = document.createElement('div');
	host.append(el);
	document.body.append(host);
	t.onTestFinished(() => host.remove());
	el.style.cssText =
		'width:80px;height:40px;--path:path("M 80 20 H 120");offset:var(--path);--t:offset-path 2s linear allow-discrete;transition:var(--t)!important;transition-duration:2s!important';
	const path = getComputedStyle(el).offsetPath;
	expect(path).not.toBe('none');
	el.style.setProperty('--path', 'none');
	const transition = el
		.getAnimations()
		.find(
			(a) =>
				a instanceof CSSTransition && a.transitionProperty === 'offset-path',
		);
	if (!transition) throw new Error('Expected an offset-path transition');
	transition.pause();
	transition.currentTime = 500;
	await transition.ready;
	expect(getComputedStyle(el).offsetPath).toBe(path);
	const {left} = host.getBoundingClientRect();
	expect(el.getBoundingClientRect().left - left).toBe(40);
	{
		using plan = calculateTransforms({
			layoutTranslation: null,
			element: el,
			rootElement: host,
			filterHandled: null,
			isolated: false,
			textMeasurement: null,
			transformStyleCache: new WeakMap(),
		});
		expect(plan.totalMatrix.e).toBe(40);
	}

	expect(el.style.getPropertyValue('offset')).toBe('var(--path)');
	expect(getComputedStyle(el).offsetPath).toBe(path);
	expect(el.getAnimations()).toContain(transition);
	expect(transition.currentTime).toBe(500);
	transition.currentTime = 1500;
	expect(getComputedStyle(el).offsetPath).toBe('none');
});

// Chromium still paints a translucent line when a nearly edge-on panel
// straddles pixel centers. Four-sample coverage drops that line entirely.
test('preserves the edges of perspective panels with and without text clipping', async (t) => {
	if (
		t.task.file.projectName !== 'chromium' ||
		hasHardImageEdges() ||
		!(await navigator.gpu?.requestAdapter())
	)
		return t.skip();

	const panels = (overflow: 'hidden' | 'visible') => ({
		id: 'projected-labels',
		width: 256,
		height: 264,
		fps: 30,
		durationInFrames: 1,
		component: () => (
			<>
				{[
					{
						left: 0,
						top: 0,
						transform:
							'perspective(420px) rotateY(-30deg) rotateX(12deg) scale(0.7)',
					},
					// Place the edge-on lines at x=8 and y=256 in the clear margins.
					{
						left: -120,
						top: 0,
						transform:
							'translateX(.5px) perspective(420px) rotateY(89.99deg) scale(.7)',
					},
					{
						left: 0,
						top: 128,
						transform:
							'translateY(.5px) perspective(420px) rotateX(89.99deg) scale(.7)',
					},
				].map((style) => (
					<div
						key={style.transform}
						style={{
							position: 'absolute',
							width: 256,
							height: 256,
							overflow,
							backgroundColor: 'rgb(10, 17, 27)',
							color: 'white',
							display: 'flex',
							alignItems: 'center',
							justifyContent: 'center',
							font: 'bold 44px Arial',
							...style,
						}}
					>
						<div>Title</div>
					</div>
				))}
			</>
		),
	});
	const panel = panels('hidden');
	await page.viewport(panel.width, panel.height);
	const reference = await captureNativeReference(panel, 0, {
		omitBackground: true,
	});
	// Without clipping, the same labels still fit within the panels.
	for (const overflow of ['hidden', 'visible'] as const) {
		const actual = await renderStillOnWeb({
			composition: panels(overflow),
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		expect(
			(await compareNativePixels(reference, await actual.blob({format: 'png'})))
				.mismatchedPixels,
			overflow,
		).toBe(0);
	}
});

test('alternates cropped textures and solid panels in one export', async (t) => {
	if (
		t.task.file.projectName !== 'chromium' ||
		!(await navigator.gpu?.requestAdapter())
	)
		return t.skip();
	const controller = new AbortController();
	using renderer = makeProjectedFill(controller.signal);
	const target = new OffscreenCanvas(12, 4).getContext('2d')!;
	const source = new OffscreenCanvas(6, 6).getContext('2d')!;
	const panel = (x: number) => ({
		dimensions: new DOMRect(0, 0, 4, 4),
		matrix: new DOMMatrix().translate(x, 0),
		opacity: 1,
		color: null,
		sampleThinStrip: false,
	});
	const texture = {canvas: source.canvas, x: 1, y: 1};
	source.fillStyle = 'red';
	source.fillRect(1, 1, 4, 4);
	expect(await renderer.draw(target, [{...panel(0), texture}])).toBe(true);
	expect(
		await renderer.draw(target, [{...panel(4), color: 'rgb(0, 255, 0)'}]),
	).toBe(true);
	source.fillStyle = 'blue';
	source.fillRect(1, 1, 4, 4);
	expect(await renderer.draw(target, [{...panel(8), texture}])).toBe(true);
	controller.abort();
	expect(await renderer.draw(target, [{...panel(0), texture}])).toBe(false);
	const expected = new OffscreenCanvas(12, 4).getContext('2d')!;
	for (const [i, color] of ['red', 'lime', 'blue'].entries()) {
		expected.fillStyle = color;
		expected.fillRect(i * 4, 0, 4, 4);
	}

	expect(target.getImageData(0, 0, 12, 4).data).toEqual(
		expected.getImageData(0, 0, 12, 4).data,
	);
});

test('leaves textured panels for the existing projection path without a WebGPU adapter', async (t) => {
	if (!navigator.gpu) return t.skip();
	const adapter = vi
		.spyOn(navigator.gpu, 'requestAdapter')
		.mockResolvedValue(null);
	try {
		using renderer = makeProjectedFill(null);
		const context = new OffscreenCanvas(4, 4).getContext('2d')!;
		context.fillStyle = 'red';
		context.fillRect(0, 0, 4, 4);
		const drawn = await renderer.draw(context, [
			{
				color: null,
				texture: {canvas: new OffscreenCanvas(4, 4), x: 0, y: 0},
				dimensions: new DOMRect(0, 0, 4, 4),
				matrix: new DOMMatrix(),
				opacity: 1,
				sampleThinStrip: false,
			},
		]);
		expect(drawn).toBe(false);
		expect(Array.from(context.getImageData(1, 1, 1, 1).data)).toEqual([
			255, 0, 0, 255,
		]);
	} finally {
		adapter.mockRestore();
	}
});

test.for([
	{shadow: '0 -2px red', x: 128, y: 63},
	{shadow: '0 2px red', x: 128, y: 192},
	{shadow: '-2px 0 red', x: 63, y: 128},
	{shadow: '2px 0 red', x: 192, y: 128},
])(
	'keeps the $shadow shadow outside a projected panel',
	async ({shadow, x, y}, t) => {
		if (
			t.task.file.projectName !== 'chromium' ||
			hasHardImageEdges() ||
			!navigator.gpu
		)
			return t.skip();
		const actual = await (
			await renderStillOnWeb({
				composition: {
					id: 'projected-overflow',
					width: 256,
					height: 256,
					fps: 30,
					durationInFrames: 1,
					component: () => (
						<div
							style={{
								position: 'absolute',
								left: 64,
								top: 64,
								width: 128,
								height: 128,
								backgroundColor: 'blue',
								transform:
									x === 128
										? 'perspective(600px) rotateY(1deg)'
										: 'perspective(600px) rotateX(1deg)',
							}}
						>
							<div
								style={{
									position: 'absolute',
									inset: 0,
									boxShadow: shadow,
									outlineWidth: 0,
								}}
							/>
						</div>
					),
				},
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		const bmp = await createImageBitmap(actual);
		const ctx = new OffscreenCanvas(256, 256).getContext('2d')!;
		ctx.drawImage(bmp, 0, 0);
		bmp.close();
		expect(Array.from(ctx.getImageData(x, y, 1, 1).data)).toEqual([
			255, 0, 0, 255,
		]);
	},
);

test.for([
	'perspective',
	'orthographic',
	'translated',
	'nested',
	'nested-perspective',
	'nested-span',
	'nested-zoom',
	'viewport-zoom',
	'viewport-zoom-y',
	'isolated-gradient',
	'isolated-text',
	'isolated-span',
	'nested-edge-span',
	'nested-crossing',
	'nested-translucent',
	'nested-opacity',
] as const)(
	'aligns a fractional %s card with its layout origin',
	async (mode, t) => {
		if (t.task.file.projectName !== 'chromium') return t.skip();
		const frames = await renderFramesOnWeb({
			composition: fractionalCard(mode),
			frames: [0, 1, 2, 3],
			inputProps: {},
			allowHtmlInCanvas: false,
			licenseKey: 'free-license',
		});
		const [reference, near, half, moved] = await Promise.all(
			frames.map((frame) => frame.blob({format: 'png'})),
		);
		// Chrome paints these three layout offsets on the same plane. Once the
		// origin crosses the next pixel the card must actually move.
		for (const actual of [near, half]) {
			expect(
				(await compareNativePixels(reference, actual)).mismatchedPixels,
			).toBe(0);
		}

		expect(
			(await countNativePixels(reference, moved)).mismatchedPixels,
		).toBeGreaterThan(0);
	},
);

test.for([
	['nested-translate', 'nested-transform'],
	['nested-shear-translate', 'nested-shear-transform'],
	['nested-edge-translate', 'nested-edge-transform'],
	['nested-opacity-transform', 'nested-opacity-child'],
	['nested-opacity-parent', 'nested-opacity-child'],
] as const)('applies translation once to %s', async ([mode, equivalent], t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const render = async (kind: Parameters<typeof fractionalCard>[0]) =>
		(
			await renderStillOnWeb({
				composition: fractionalCard(kind),
				frame: 1,
				inputProps: {},
				allowHtmlInCanvas: false,
				licenseKey: 'free-license',
			})
		).blob({format: 'png'});
	const translated = await render(mode);
	const control = await render(equivalent);
	expect(
		(await compareNativePixels(control, translated)).mismatchedPixels,
	).toBe(0);
});

test('samples projected gradients and flattened solid edges on their raster grids', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	// The viewport determines the gradient crop. Share a native reference
	// while keeping each exported plane in its own 100px viewport.
	const cases = (['viewport-zoom', 'viewport-zoom-y'] as const).map((mode) => ({
		composition: fractionalCard(mode),
		frame: 1,
	}));
	const grid = makeNativeGrid({cases, columns: 2}, 'transparent');
	const {innerWidth, innerHeight} = window;
	t.onTestFinished(() => page.viewport(innerWidth, innerHeight));
	await page.viewport(grid.width, grid.height);
	const native = await captureNativeReference(grid, 0);
	const ctx = new OffscreenCanvas(grid.width, grid.height).getContext('2d')!;
	await page.viewport(grid.cellWidth, grid.cellHeight);
	for (const [index, {composition, frame}] of cases.entries()) {
		const result = await renderStillOnWeb({
			composition,
			frame,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		ctx.drawImage(await result.canvas(), index * grid.cellWidth, 0);
	}

	await expectExactPixels(grid, native, await ctx.canvas.convertToBlob());
	if (hasHardImageEdges()) return;
	await expectNativePixels({
		columns: 4,
		cases: [true, false].flatMap((vertical) =>
			[4, 40].flatMap((size) =>
				[0, 0.375].map((offset) => ({
					frame: 0,
					composition: flattenedSolid(vertical, size, offset, 'white'),
				})),
			),
		),
	});
});

test('keeps a flattened face inside its parent brightness filter', async (t) => {
	if (t.task.file.projectName !== 'chromium' || hasHardImageEdges())
		return t.skip();
	const render = async (paint: 'black' | 'filtered') =>
		(
			await renderStillOnWeb({
				composition: flattenedSolid(true, 40, 0.375, paint),
				frame: 0,
				inputProps: {},
				allowHtmlInCanvas: false,
				licenseKey: 'free-license',
			})
		).blob({format: 'png'});
	expect(
		(await compareNativePixels(await render('black'), await render('filtered')))
			.mismatchedPixels,
	).toBe(0);
});

test('keeps the layout bounds of a nested span crossing the camera plane', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	// Collapsed whitespace forces the texture path without adding visible content.
	const render = async (withWhitespace: boolean) =>
		(
			await renderStillOnWeb({
				composition: {
					...fractionalCard('nested-span'),
					component: () => (
						<div
							style={{
								position: 'absolute',
								left: 30.375,
								top: 30,
								width: 120,
								height: 120,
								transform: 'rotateX(25deg)',
							}}
						>
							<span
								style={{
									position: 'absolute',
									left: 30,
									top: 30,
									width: 4,
									height: 48,
									backgroundColor: 'white',
									transform: 'matrix3d(4,0,0,0.6,0,1,0,0,0,0,1,0,0,0,0,1)',
								}}
							>
								{withWhitespace ? ' ' : null}
							</span>
						</div>
					),
				},
				frame: 0,
				inputProps: {},
				allowHtmlInCanvas: false,
				licenseKey: 'free-license',
			})
		).blob({format: 'png'});
	expect(
		(await compareNativePixels(await render(true), await render(false)))
			.mismatchedPixels,
	).toBe(0);
});

test.for(['ancestor', 'card', 'tilted parent'] as const)(
	'keeps a tilted gradient aligned with a translated %s',
	async (mode, t) => {
		if (t.task.file.projectName !== 'chromium') return t.skip();
		const render = async (left: number) =>
			(
				await renderStillOnWeb({
					composition: {
						...fractionalCard('orthographic'),
						component: () => (
							<div
								style={{
									...(mode === 'tilted parent'
										? {
												position: 'absolute',
												left: 30,
												top: 0,
												width: 220,
												height: 140,
												translate: '0.6px 0',
												transform: 'rotateX(25deg)',
											}
										: {
												translate: mode === 'ancestor' ? '0.25px 0' : undefined,
											}),
								}}
							>
								<div
									style={{
										position: 'absolute',
										left,
										translate: mode === 'card' ? '0.4px 0' : undefined,
										top: 32,
										width: 160,
										height: 80,
										background: 'linear-gradient(90deg,red 50%,blue 50%)',
										transform: 'rotateX(25deg)',
									}}
								/>
							</div>
						),
					},
					frame: 0,
					inputProps: {},
					allowHtmlInCanvas: false,
					licenseKey: 'free-license',
				})
			).blob({format: 'png'});
		const reference = await render(30.625);
		for (const left of mode === 'ancestor'
			? [30.75, 30.875]
			: [30.5, 30.5 + 1 / 64]) {
			expect(
				(await compareNativePixels(reference, await render(left)))
					.mismatchedPixels,
			).toBe(0);
		}

		expect(
			(await compareNativePixels(reference, await render(30.5 - 1 / 64)))
				.mismatchedPixels,
		).toBeGreaterThan(0);
	},
);

test.for([
	{name: 'wrapped text', wrapped: true},
	{name: 'translated ancestor', ancestor: true, groupBackground: 'red'},
	{name: 'solid group', groupBackground: 'red'},
	{name: 'gradient group', groupBackground: 'linear-gradient(90deg,red,blue)'},
	{name: 'mask', maskImage: 'linear-gradient(90deg,transparent,#000 40%)'},
	{name: 'clip', clipPath: 'inset(0 10% round 12px)'},
	{name: 'blur', filter: 'blur(1.5px)', overflow: 'hidden' as const},
	{name: 'shadow', filter: 'drop-shadow(8px 10px 4px black)'},
])(
	'keeps a projected $name aligned with its card',
	async ({ancestor, wrapped, groupBackground, ...effect}, t) => {
		if (t.task.file.projectName !== 'chromium') return t.skip();
		const render = async (left: number, top: number, shift = 0) =>
			(
				await renderStillOnWeb({
					composition: {
						...fractionalCard('perspective'),
						width: 360,
						height: 200,
						component: () => (
							<div
								style={{
									position: 'absolute',
									left,
									top,
									width: 220,
									height: 88,
									borderRadius: 16,
									background: '#172034',
									color: 'white',
									font: 'bold 28px Arial',
									lineHeight: '88px',
									textAlign: 'center',
									transform: 'perspective(450px) rotateY(-11deg)',
									...effect,
								}}
							>
								{wrapped ? (
									<div
										style={{
											position: 'absolute',
											left: 30,
											top: 8,
											width: 76,
											font: '18px/22px Arial',
											transform: 'rotate(30deg)',
											transformOrigin: '0 0',
										}}
									>
										Tilted title card
									</div>
								) : groupBackground ? (
									<div
										style={{
											transform:
												ancestor && shift
													? 'translateX(' + shift + 'px)'
													: undefined,
											position: 'absolute',
											inset: 0,
										}}
									>
										<div
											style={{
												position: 'absolute',
												left: 20,
												top: 16,
												width: 40,
												height: 48,
												opacity: 0.8,
												background: groupBackground,
												transform:
													!ancestor && shift
														? 'translateX(' + shift + 'px)'
														: undefined,
											}}
										>
											<div
												style={{width: 16, height: 16, background: 'lime'}}
											/>
										</div>
									</div>
								) : (
									'Title card'
								)}
							</div>
						),
					},
					frame: 0,
					inputProps: {},
					allowHtmlInCanvas: false,
					licenseKey: 'free-license',
				})
			).blob({format: 'png'});
		const ref = await render(39, 52);
		if (groupBackground) {
			const moved = await render(39.375, 52, 0.25);
			expect(
				(await compareNativePixels(ref, moved)).mismatchedPixels,
			).toBeGreaterThan(0);
			expect(
				(await compareNativePixels(moved, await render(39, 52, 0.25)))
					.mismatchedPixels,
			).toBe(0);
		}

		for (const [x, y] of [
			[39.375, 52],
			[38.75, 52.375],
		]) {
			expect(
				(await compareNativePixels(ref, await render(x, y))).mismatchedPixels,
			).toBe(0);
		}

		expect(
			(await compareNativePixels(ref, await render(39.5, 52))).mismatchedPixels,
		).toBeGreaterThan(0);
	},
);

test.for([
	'translation',
	'group',
	'ancestor-flat',
	'ancestor',
	'ancestor-y',
	'width',
	'height',
] as const)('keeps projected child %s on the card grid', async (mode, t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const ancestor = mode.startsWith('ancestor');
	const offset = mode === 'ancestor-y' ? '0 0.5px' : '0.5px 0';
	const translated = mode === 'translation' || mode === 'group';
	const child = (alternate: boolean) => (
		<div
			style={{
				position: 'absolute',
				left: 20,
				top: 20,
				width: mode === 'width' ? (alternate ? 40.5 : 41) : 40,
				height: mode === 'height' ? (alternate ? 40.5 : 41) : 40,
				background: 'white',
				transform:
					translated || mode === 'ancestor-flat'
						? undefined
						: 'translateZ(1px)',
			}}
		/>
	);
	const render = async (alternate: boolean) =>
		(
			await renderStillOnWeb({
				composition: {
					...fractionalCard('orthographic'),
					width: 240,
					height: 200,
					component: () => {
						const card = (
							<div
								style={{
									position: 'absolute',
									left: translated || ancestor ? 30.375 : 30,
									top: mode === 'ancestor-y' ? 30.375 : 30,
									width: 160,
									height: 120,
									translate: translated && alternate ? '0.5px 0' : undefined,
									transform:
										translated && !alternate
											? 'translateX(0.5px) rotateX(25deg)'
											: 'rotateX(25deg)',
								}}
							>
								{mode === 'group' || ancestor ? (
									<div
										style={{
											position: 'absolute',
											inset: ancestor ? 20 : 0,
											opacity: 0.8,
											background: 'navy',
										}}
									>
										{child(alternate)}
									</div>
								) : (
									child(alternate)
								)}
							</div>
						);
						return ancestor ? (
							<div
								style={{
									position: 'absolute',
									inset: 0,
									translate: alternate ? offset : undefined,
									transform: alternate
										? undefined
										: mode === 'ancestor-y'
											? 'translateY(0.5px)'
											: 'translateX(0.5px)',
								}}
							>
								{card}
							</div>
						) : (
							card
						);
					},
				},
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	expect(
		(await compareNativePixels(await render(false), await render(true)))
			.mismatchedPixels,
	).toBe(0);
});

test.for([
	{axis: 'x', solid: false},
	{axis: 'y', solid: false},
	{axis: 'x', solid: true},
	{axis: 'y', solid: true},
] as const)(
	'retains outer $axis translation when capturing an opacity group before a tilted card (solid=$solid)',
	async ({axis, solid}, t) => {
		if (t.task.file.projectName !== 'chromium') return t.skip();
		const render = async (individual: boolean) =>
			(
				await renderStillOnWeb({
					composition: {
						...fractionalCard('orthographic'),
						width: 240,
						height: 200,
						component: () => (
							<div
								style={{
									position: 'absolute',
									inset: 0,
									translate: individual
										? axis === 'x'
											? '0.5px 0'
											: '0 0.5px'
										: undefined,
									transform: individual
										? undefined
										: axis === 'x'
											? 'translateX(0.5px)'
											: 'translateY(0.5px)',
								}}
							>
								<div
									style={{
										position: 'absolute',
										inset: 0,
										background: 'navy',
										opacity: 0.8,
									}}
								>
									<div
										style={{
											position: 'absolute',
											left: 30.375,
											top: 30.375,
											width: 160,
											height: 120,
											background: solid
												? 'red'
												: 'linear-gradient(90deg,red,blue)',
											transform: 'rotateX(25deg)',
										}}
									/>
								</div>
							</div>
						),
					},
					frame: 0,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		expect(
			(await compareNativePixels(await render(false), await render(true)))
				.mismatchedPixels,
		).toBe(0);
	},
);

test('a restarted backdrop walk retains fractional scrolling above the layer', (t) => {
	const root = document.createElement('div');
	root.style.cssText = 'position:fixed;inset:0;overflow:auto';
	const layer = document.createElement('div');
	layer.style.cssText = 'position:relative;opacity:0.8;height:200vh';
	const card = document.createElement('div');
	card.style.cssText =
		'position:absolute;top:10px;left:10px;width:40px;height:30px;transform:rotate(90deg);backdrop-filter:blur(2px)';
	layer.append(card);
	root.append(layer);
	document.body.append(root);
	t.onTestFinished(() => root.remove());
	Object.defineProperty(root, 'scrollTop', {value: 0.5});
	for (const node of [layer, card]) {
		const bounds = node.getBoundingClientRect.bind(node);
		node.getBoundingClientRect = () => {
			const r = bounds();
			return new DOMRect(r.left, r.top - root.scrollTop, r.width, r.height);
		};
	}

	using plan = calculateTransforms({
		layoutTranslation: {x: 0, y: 0, scrollRoot: root},
		filterHandled: null,
		textMeasurement: null,
		element: card,
		rootElement: layer,
		transformStyleCache: new WeakMap(),
		isolated: false,
	});
	const geometry = plan.getProjectedFillGeometry({x: 0, y: 0});
	expect(geometry.dimensions.top).toBe(9.5);
	expect(geometry.matrix.toJSON()).toEqual(plan.totalMatrix.toJSON());
});
