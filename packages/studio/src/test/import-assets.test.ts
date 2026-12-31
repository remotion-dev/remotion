import {expect, test} from 'bun:test';
import {
	getComponentDimensions,
	getElementPositionForDrop,
	hasSvgFile,
} from '../components/import-assets';

test('detects whether dropped files include an SVG', () => {
	expect(
		hasSvgFile([
			new File(['svg'], 'icon.SVG'),
			new File(['image'], 'image.png'),
		]),
	).toBe(true);
	expect(hasSvgFile([new File(['image'], 'image.png')])).toBe(false);
});

test('uses explicit component dimensions from drag data', () => {
	expect(
		getComponentDimensions({
			componentName: 'Heart',
			supportsTiming: true,
			dimensions: {width: 110, height: 100},
			importName: 'Heart',
			importPath: '@remotion/shapes',
			props: [
				{name: 'height', value: 100},
				{name: 'aspectRatio', value: 1.1},
			],
		}),
	).toEqual({width: 110, height: 100});
});

test('falls back to generic component dimensions', () => {
	expect(
		getComponentDimensions({
			componentName: 'CustomBox',
			supportsTiming: false,
			importName: 'CustomBox',
			importPath: './CustomBox',
			props: [
				{name: 'width', value: 320},
				{name: 'height', value: 180},
			],
		}),
	).toEqual({width: 320, height: 180});
});

test('places dimensionless Elements at the composition origin', () => {
	expect(
		getElementPositionForDrop({
			dimensions: null,
			dropPosition: {centerX: 500, centerY: 300},
		}),
	).toBe(null);
});

test('centers fixed-size Elements at the drop position', () => {
	expect(
		getElementPositionForDrop({
			dimensions: {width: 680, height: 138},
			dropPosition: {centerX: 500, centerY: 300},
		}),
	).toEqual({x: 160, y: 231});
});

test('does not position Elements without a drop position', () => {
	expect(
		getElementPositionForDrop({
			dimensions: {width: 680, height: 138},
			dropPosition: null,
		}),
	).toBe(null);
});
