import {expect, test} from 'bun:test';
import {
	getDecimalPlaces,
	getTimelineDisplayDecimalPlaces,
} from '../decimal-places';

test('getDecimalPlaces supports scientific notation', () => {
	expect(getDecimalPlaces(1e-7)).toBe(7);
	expect(getDecimalPlaces(1.25e-7)).toBe(9);
	expect(getDecimalPlaces(1.25e2)).toBe(0);
});

test('getTimelineDisplayDecimalPlaces uses the default cap if step is coarser', () => {
	expect(
		getTimelineDisplayDecimalPlaces({
			defaultDecimalPlaces: 2,
			step: 1,
		}),
	).toBe(2);
});

test('getTimelineDisplayDecimalPlaces respects more precise steps', () => {
	expect(
		getTimelineDisplayDecimalPlaces({
			defaultDecimalPlaces: 2,
			step: 0.001,
		}),
	).toBe(3);
});
