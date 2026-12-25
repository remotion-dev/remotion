import {expect, test} from 'vitest';
import {getPrecomposedLayerGeometry} from '../drawing/get-precomposed-layer-geometry';
import {
	projectedShadow,
	projectedShadowScale,
	shadowSourceScale,
	usesShadowSurface,
} from '../drawing/projected-shadow';

test.each([
	{width: 160, height: 80, projectedWidth: 240, expected: 1.5},
	{width: 128, height: 96, projectedWidth: 160.0005, expected: 1.25},
	{width: 128, height: 96, projectedWidth: 160.002, expected: 1},
	// The other edge must also project to a whole number of pixels.
	{width: 128, height: 95, projectedWidth: 160.0005, expected: 1},
	// Keep the original density when fractional zoom exceeds the texture budget.
	{width: 3280, height: 96, projectedWidth: 4100, expected: 1},
])(
	'selects density $expected for a $width × $height plane projected to width $projectedWidth',
	({width, height, projectedWidth, expected}) => {
		const totalMatrix = new DOMMatrix();
		totalMatrix.m44 = width / projectedWidth;
		const layer = getPrecomposedLayerGeometry({
			precomposeRect: new DOMRect(0, 0, width, height),
			dimensions: new DOMRect(0, 0, width, height),
			totalMatrix,
			parentRect: new DOMRect(0, 0, 5000, 5000),
			scale: 1,
			is3DPrecomposition: true,
			directProjection: false,
			alignBackdrop: false,
			gradientDepth: null,
			preserveGradientDensity: null,
			perspectiveShadow: false,
		});
		expect(layer.scale).toBe(expected);
		// Aligned textures must still use group compositing unless direct projection is requested.
		expect(layer.projectedRect ?? null).toBeNull();
	},
);

test('samples perspective shadows at the projected density of the filter input', () => {
	const matrix = new DOMMatrix();
	matrix.a = 0.25;
	const input = new DOMRect(-50, -20, 100, 40);
	expect(projectedShadowScale(matrix, input)).toBeNull();
	matrix.m14 = 1 / 100;
	expect(projectedShadowScale(matrix, input)).toBe(0.5);

	// Overflowing content shifts the center to x=25. The two derivatives
	// there are 0.25 / w² and 1 / w, where w=1.25.
	expect(
		projectedShadowScale(matrix, new DOMRect(-50, -20, 150, 40)),
	).toBeCloseTo(Math.sqrt(0.25 / 1.25 ** 3), 12);
	expect(projectedShadowScale(matrix.translate(-100, 0), input)).toBeNull();
});

test('keeps the perspective sample grid aligned when the shadow adds padding', () => {
	const matrix = new DOMMatrix();
	matrix.a = 0.25;
	matrix.m14 = 0.01;
	const canvas = new OffscreenCanvas(10, 4);
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = 'black';
	ctx.fillRect(0, 0, 10, 4);
	ctx.fillStyle = 'rgb(200, 100, 40)';
	for (let x = 1; x < 9; x += 2) ctx.fillRect(x, 0, 1, 4);

	const bounds = new DOMRect(-4, -2, 8, 4);
	using shadow = projectedShadow({
		matrix,
		input: bounds,
		viewport: {width: 1280, height: 720},
		dimensions: bounds,
		layerRect: new DOMRect(-5, -2, 10, 4),
		layerScale: 1,
		scale: 1,
		canvas,
	});
	if (!shadow) throw new Error('Expected a reduced shadow surface');
	expect(shadow.rect.toJSON()).toEqual(new DOMRect(-6, -2, 12, 4).toJSON());
	const pixels = shadow.canvas.getContext('2d')!.getImageData(1, 0, 4, 2);
	expect([...pixels.data]).toEqual(Array(8).fill([100, 50, 20, 255]).flat());
});

test('rounds the projected source density in output pixels before filtering', () => {
	const matrix = new DOMMatrix().scale(1.45);
	matrix.m14 = 0.001;
	const dimensions = new DOMRect(0, 0, 100, 60);
	const options = {matrix, dimensions, layerRect: dimensions};
	expect(shadowSourceScale({...options, scale: 1})).toBe(1);
	expect(shadowSourceScale({...options, scale: 2})).toBe(3);
	expect(
		shadowSourceScale({
			...options,
			scale: 2,
			layerRect: new DOMRect(0, 0, 1800, 2000),
		}),
	).toBe(2);
});

test('retains a single tile at the aligned GPU boundary', () => {
	const viewport = {width: 1280, height: 720};
	const layer = {width: 588, height: 384};
	expect(usesShadowSurface({...layer, viewport})).toBe(false);
	expect(usesShadowSurface({...layer, viewport, height: 385})).toBe(true);
	expect(usesShadowSurface({...layer, viewport, width: 641})).toBe(true);
	expect(usesShadowSurface({...layer, viewport: null})).toBe(true);
});

test.each([0, 150])(
	'anchors the perspective filter grid to the source for a %dpx shadow',
	(offset) => {
		const totalMatrix = new DOMMatrix();
		totalMatrix.a = 2;
		totalMatrix.m14 = 1 / 128;
		totalMatrix.m44 = 0.75;
		// At the center x=32, w=1 and the area scale is 2 * 0.75.
		const layer = getPrecomposedLayerGeometry({
			dimensions: new DOMRect(8, 12, 48, 50),
			precomposeRect: new DOMRect(8, 12, 48 + offset, 50),
			totalMatrix,
			parentRect: new DOMRect(0, 0, 400, 400),
			scale: 1,
			is3DPrecomposition: true,
			directProjection: false,
			alignBackdrop: false,
			preserveGradientDensity: false,
			gradientDepth: null,
			perspectiveShadow: true,
		});
		expect(layer.scale).toBe(Math.sqrt(1.5));
		expect((8 - layer.rect.left) * layer.scale).toBeCloseTo(1);
		expect((12 - layer.rect.top) * layer.scale).toBeCloseTo(1);
		expect(Math.ceil(layer.rect.width * layer.scale)).toBe(
			Math.ceil((48 + offset) * Math.sqrt(1.5)) + 2,
		);
	},
);

test('keeps the original texture when the filter guard pixel crosses the camera', () => {
	const totalMatrix = new DOMMatrix();
	totalMatrix.m14 = -1 / 64;
	const dimensions = new DOMRect(0, 0, 63.99, 24);
	const options = {
		dimensions,
		precomposeRect: dimensions,
		totalMatrix,
		parentRect: new DOMRect(0, 0, 400, 400),
		scale: 1,
		is3DPrecomposition: true,
		directProjection: false,
		alignBackdrop: false,
		preserveGradientDensity: false,
		gradientDepth: null,
	};
	expect(
		getPrecomposedLayerGeometry({...options, perspectiveShadow: true}),
	).toEqual(
		getPrecomposedLayerGeometry({...options, perspectiveShadow: false}),
	);
});
