import {expect, test} from 'bun:test';
import {getCanvasOutlinePoint} from '../outline-geometry';

test('a point of an outline in perspective follows the perspective', () => {
	const points = [
		{x: 0, y: 0},
		{x: 100, y: 20},
		{x: 100, y: 80},
		{x: 0, y: 100},
	] as const;
	expect(getCanvasOutlinePoint(points, [0, 0])).toEqual({x: 0, y: 0});
	expect(getCanvasOutlinePoint(points, [1, 1])).toEqual({x: 100, y: 80});
	const center = getCanvasOutlinePoint(points, [0.5, 0.5]);
	expect(center.x).toBeCloseTo(100 / 1.6);
	expect(center.y).toBeCloseTo(50);
});

test('a point of an outline without a perspective transform is mixed between its edges', () => {
	// The right and the bottom edge lie on one line.
	const points = [
		{x: 0, y: 0},
		{x: 100, y: 0},
		{x: 50, y: 50},
		{x: 0, y: 100},
	] as const;
	expect(getCanvasOutlinePoint(points, [0.25, 0.75])).toEqual({
		x: 15.625,
		y: 65.625,
	});
});
