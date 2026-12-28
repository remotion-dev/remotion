import {afterEach, expect, test} from 'bun:test';
import {getLinkedScale} from '../linked-scale';
import {
	parseCssRotationToDegrees,
	parseCssRotationToEuler,
} from '../rotation-value';
import {
	axisValueToUv,
	parsedTransformOriginToUv,
	parseTransformOrigin,
	parseTransformOriginZ,
} from '../transform-origin-value';

const originalDomMatrix = Object.getOwnPropertyDescriptor(
	globalThis,
	'DOMMatrix',
);

afterEach(() => {
	if (originalDomMatrix) {
		Object.defineProperty(globalThis, 'DOMMatrix', originalDomMatrix);
	} else {
		delete (globalThis as {DOMMatrix?: unknown}).DOMMatrix;
	}
});

const setDomMatrix = (value: unknown) => {
	Object.defineProperty(globalThis, 'DOMMatrix', {
		configurable: true,
		writable: true,
		value,
	});
};

test('a linked scale with a zero base sets both axes to the clamped value', () => {
	expect(
		getLinkedScale({
			axis: 'x',
			newValue: 5,
			baseX: 0,
			baseY: 2,
			min: 0,
			max: 3,
		}),
	).toEqual([3, 3]);
	expect(
		getLinkedScale({
			axis: 'y',
			newValue: 2,
			baseX: 1,
			baseY: 0,
			min: 0,
			max: 3,
		}),
	).toEqual([2, 2]);
});

test('a linked scale keeps the ratio when the other axis reaches a limit', () => {
	expect(
		getLinkedScale({
			axis: 'x',
			newValue: 2,
			baseX: 1,
			baseY: 2,
			min: 0,
			max: 3,
		}),
	).toEqual([1.5, 3]);
	expect(
		getLinkedScale({
			axis: 'y',
			newValue: 2,
			baseX: 2,
			baseY: 1,
			min: 0,
			max: 3,
		}),
	).toEqual([3, 1.5]);
	expect(
		getLinkedScale({
			axis: 'x',
			newValue: 0.5,
			baseX: 2,
			baseY: 1,
			min: 0.5,
			max: 3,
		}),
	).toEqual([1, 0.5]);
});

test('a linked scale keeps the ratio when the changed axis reaches a limit', () => {
	expect(
		getLinkedScale({
			axis: 'x',
			newValue: 5,
			baseX: 1,
			baseY: 0.1,
			min: 0,
			max: 3,
		}),
	).toEqual([3, 0.3]);
	expect(
		getLinkedScale({
			axis: 'x',
			newValue: 150,
			baseX: 60,
			baseY: 30,
			min: 0,
			max: 100,
		}),
	).toEqual([100, 50]);
	expect(
		getLinkedScale({
			axis: 'y',
			newValue: 150,
			baseX: 30,
			baseY: 60,
			min: 0,
			max: 100,
		}),
	).toEqual([50, 100]);
});

test('a CSS rotation that is not parsed is 0 without DOMMatrix', () => {
	setDomMatrix(undefined);
	expect(parseCssRotationToDegrees('calc(45deg * 2)')).toBe(0);
	expect(parseCssRotationToEuler('calc(45deg * 2)')).toEqual([0, 0, 0]);
	expect(parseCssRotationToDegrees('45deg')).toBe(45);
});

test('a CSS rotation that is not parsed is read with DOMMatrix', () => {
	const read: string[] = [];
	setDomMatrix(
		class {
			a = 0;
			b = 1;
			constructor(value: string) {
				read.push(value);
			}
		},
	);
	expect(parseCssRotationToDegrees('calc(45deg * 2)')).toBe(90);
	expect(parseCssRotationToEuler('calc(45deg * 2)')).toEqual([0, 0, 90]);
	expect(read).toEqual(['rotate(calc(45deg * 2))', 'rotate(calc(45deg * 2))']);
});

test('a CSS rotation that DOMMatrix rejects is 0', () => {
	setDomMatrix(
		class {
			constructor() {
				throw new SyntaxError('Invalid');
			}
		},
	);
	expect(parseCssRotationToDegrees('not-a-rotation')).toBe(0);
	expect(parseCssRotationToEuler('not-a-rotation')).toEqual([0, 0, 0]);
});

test('a transform origin with a keyword and a length', () => {
	const percent = (value: number) => ({value, unit: '%' as const});
	const px = (value: number) => ({value, unit: 'px' as const});
	expect(parseTransformOrigin('top')).toEqual({
		x: percent(50),
		y: percent(0),
		z: null,
	});
	expect(parseTransformOrigin('bottom')).toEqual({
		x: percent(50),
		y: percent(100),
		z: null,
	});
	expect(parseTransformOrigin('left 10px')).toEqual({
		x: percent(0),
		y: px(10),
		z: null,
	});
	expect(parseTransformOrigin('right 10px')).toEqual({
		x: percent(100),
		y: px(10),
		z: null,
	});
	expect(parseTransformOrigin('center 10px')).toEqual({
		x: percent(50),
		y: px(10),
		z: null,
	});
	expect(parseTransformOrigin('10px center')).toEqual({
		x: px(10),
		y: percent(50),
		z: null,
	});
	expect(parseTransformOrigin('10px left')).toBeNull();
});

test('a transform origin that cannot be read is null', () => {
	const tooLarge = `${'9'.repeat(400)}px`;
	expect(parseTransformOrigin('10em')).toBeNull();
	expect(parseTransformOrigin(tooLarge)).toBeNull();
	expect(parseTransformOrigin('left foo')).toBeNull();
	expect(parseTransformOrigin('foo bar')).toBeNull();
	expect(parseTransformOrigin('left top 10%')).toBeNull();
	expect(parseTransformOrigin('left top deep')).toBeNull();
	expect(parseTransformOrigin(`left top ${tooLarge}`)).toBeNull();
	expect(parseTransformOriginZ('10%')).toBeNull();
	expect(parseTransformOriginZ('deep')).toBeNull();
	expect(parseTransformOriginZ(tooLarge)).toBeNull();
	expect(parseTransformOriginZ('2em')).toEqual({value: 2, unit: 'em'});
});

test('a transform origin has no UV coordinates on an empty layer', () => {
	expect(axisValueToUv({value: 10, unit: 'px'}, 0)).toBeNull();
	expect(axisValueToUv({value: 10, unit: '%'}, -1)).toBeNull();
	expect(axisValueToUv({value: 10, unit: 'px'}, Number.NaN)).toBeNull();
	const parsed = parseTransformOrigin('10px 20px');
	expect(parsed).not.toBeNull();
	expect(
		parsedTransformOriginToUv({parsed: parsed!, width: 100, height: 0}),
	).toBeNull();
	expect(
		parsedTransformOriginToUv({parsed: parsed!, width: 100, height: 40}),
	).toEqual([0.1, 0.5]);
});
