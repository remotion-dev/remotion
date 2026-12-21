import {expect, test} from 'vitest';
import {getPrecomposedLayerGeometry} from '../drawing/get-precomposed-layer-geometry';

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
			perspectiveShadow: false,
		});
		expect(layer.scale).toBe(expected);
	},
);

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
			preserveGradientDensity: false,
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
		preserveGradientDensity: false,
	};
	expect(
		getPrecomposedLayerGeometry({...options, perspectiveShadow: true}),
	).toEqual(
		getPrecomposedLayerGeometry({...options, perspectiveShadow: false}),
	);
});
