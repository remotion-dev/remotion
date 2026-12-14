import {expect, test} from 'bun:test';
import {parseEditorScale, serializeEditorScale} from '../scale-value';

test('parses numeric and string scales into factors per axis', () => {
	expect(parseEditorScale(2)).toEqual([2, 2, 1]);
	expect(parseEditorScale('2 3')).toEqual([2, 3, 1]);
	expect(parseEditorScale('2 3 4')).toEqual([2, 3, 4]);
});

test('reads unsupported scales as the identity', () => {
	expect(parseEditorScale('2px 3px')).toEqual([1, 1, 1]);
	expect(parseEditorScale(undefined)).toEqual([1, 1, 1]);
});

test('serializes to the shortest scale value', () => {
	expect(serializeEditorScale([2, 2, 1])).toBe(2);
	expect(serializeEditorScale([2, 3, 1])).toBe('2 3');
	expect(serializeEditorScale([2, 3, 4])).toBe('2 3 4');
	expect(serializeEditorScale([0.1 + 0.2, 0.1 + 0.2, 1])).toBe(0.3);
});

test('round-trips a horizontal flip', () => {
	const [x, y, z] = parseEditorScale(2);
	expect(serializeEditorScale([-x, y, z])).toBe('-2 2');
});
