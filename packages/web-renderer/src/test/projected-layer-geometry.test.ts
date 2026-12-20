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
			gradientDepth: null,
			preserveGradientDensity: null,
		});
		expect(layer.scale).toBe(expected);
	},
);
