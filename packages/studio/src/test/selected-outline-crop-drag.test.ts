import {expect, test} from 'bun:test';
import {getSelectedOutlineCropDragValues} from '../components/selected-outline-drag';

const emptyCrop = {
	cropLeft: 0,
	cropRight: 0,
	cropTop: 0,
	cropBottom: 0,
};

const decimalPlaces = (value: number) => {
	const serialized = String(value);
	const decimalIndex = serialized.indexOf('.');
	return decimalIndex === -1 ? 0 : serialized.length - decimalIndex - 1;
};

test('Dragging a crop handle up to the opposite side writes at most 4 decimals', () => {
	const maxCrop = 1 - 0.25 - 1 / 150;

	const left = getSelectedOutlineCropDragValues({
		crop: {...emptyCrop, cropRight: 0.25},
		dimensions: {width: 150, height: 100},
		handle: 'left',
		uv: [2, 0.5],
	});
	expect(left.cropLeft).toBe(0.7433);
	expect(left.cropLeft).toBeLessThanOrEqual(maxCrop);
	expect(decimalPlaces(left.cropLeft)).toBeLessThanOrEqual(4);

	const right = getSelectedOutlineCropDragValues({
		crop: {...emptyCrop, cropLeft: 0.25},
		dimensions: {width: 150, height: 100},
		handle: 'right',
		uv: [-1, 0.5],
	});
	expect(right.cropRight).toBe(0.7433);
	expect(right.cropRight).toBeLessThanOrEqual(maxCrop);
	expect(decimalPlaces(right.cropRight)).toBeLessThanOrEqual(4);

	const top = getSelectedOutlineCropDragValues({
		crop: {...emptyCrop, cropBottom: 0.25},
		dimensions: {width: 100, height: 150},
		handle: 'top',
		uv: [0.5, 2],
	});
	expect(top.cropTop).toBe(0.7433);
	expect(top.cropTop).toBeLessThanOrEqual(maxCrop);
	expect(decimalPlaces(top.cropTop)).toBeLessThanOrEqual(4);

	const bottom = getSelectedOutlineCropDragValues({
		crop: {...emptyCrop, cropTop: 0.25},
		dimensions: {width: 100, height: 150},
		handle: 'bottom',
		uv: [0.5, -1],
	});
	expect(bottom.cropBottom).toBe(0.7433);
	expect(bottom.cropBottom).toBeLessThanOrEqual(maxCrop);
	expect(decimalPlaces(bottom.cropBottom)).toBeLessThanOrEqual(4);
});

test('Exact 4-decimal crop limits stay exact after clamping', () => {
	const fromExactBound = getSelectedOutlineCropDragValues({
		crop: {...emptyCrop, cropRight: 0.25},
		dimensions: {width: 100, height: 100},
		handle: 'left',
		uv: [2, 0.5],
	});
	expect(fromExactBound.cropLeft).toBe(0.75 - 0.01);
	expect(fromExactBound.cropLeft).toBe(0.74);
	expect(fromExactBound.cropLeft).toBeLessThanOrEqual(1 - 0.25 - 1 / 100);

	// 1 - 0.07 - 1/4 is mathematically 0.68, but IEEE-754 stores it just below.
	const fromIeeeBound = getSelectedOutlineCropDragValues({
		crop: {...emptyCrop, cropRight: 0.07},
		dimensions: {width: 4, height: 4},
		handle: 'left',
		uv: [2, 0.5],
	});
	expect(fromIeeeBound.cropLeft).toBe(0.68);
});

test('Crop values stay at 0 when the maximum allowed crop is not positive', () => {
	const noRoom = getSelectedOutlineCropDragValues({
		crop: {...emptyCrop, cropRight: 0.5},
		dimensions: {width: 1, height: 1},
		handle: 'left',
		uv: [2, 0.5],
	});
	expect(1 - 0.5 - 1 / 1).toBeLessThanOrEqual(0);
	expect(noRoom.cropLeft).toBe(0);

	const minimumVisibleTooLarge = getSelectedOutlineCropDragValues({
		crop: {...emptyCrop, cropRight: 0.6},
		dimensions: {width: 2, height: 2},
		handle: 'left',
		uv: [2, 0.5],
	});
	expect(1 - 0.6 - 1 / 2).toBeLessThan(0);
	expect(minimumVisibleTooLarge.cropLeft).toBe(0);
});

test('Unclamped crop drags still round to 4 decimals', () => {
	expect(
		getSelectedOutlineCropDragValues({
			crop: emptyCrop,
			dimensions: {width: 150, height: 100},
			handle: 'left',
			uv: [0.123456, 0.5],
		}).cropLeft,
	).toBe(0.1235);
});
