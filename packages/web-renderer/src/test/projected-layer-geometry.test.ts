import {expect, test} from 'vitest';
import {getPrecomposedLayerGeometry} from '../drawing/get-precomposed-layer-geometry';
import {
	projectedShadow,
	projectedShadowScale,
} from '../drawing/projected-shadow';

test.each([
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
			preserveGradientDensity: null,
		});
		expect(layer.scale).toBe(expected);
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
