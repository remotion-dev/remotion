import {expect, test} from 'vitest';
import {sortPlanes} from '../drawing/sort-planes';

test('keeps the first equally good split and paints coplanar siblings in order', () => {
	const plane = (item: string, depth: number) => ({
		item,
		polygon: [
			[0, 0, -depth],
			[100, 0, depth],
			[100, 100, depth],
			[0, 100, -depth],
		],
		clip: [],
	});
	const sorted = sortPlanes([
		plane('first', 0),
		plane('crossing', 1),
		plane('second', 0),
		plane('last', 0),
	]);
	expect(sorted.map(({item}) => item)).toEqual([
		'crossing',
		'first',
		'second',
		'last',
		'crossing',
	]);
	expect(sorted[0].clip[0].inside).toEqual([25, 50]);
	expect(sorted[4].clip[0].inside).toEqual([75, 50]);
});
