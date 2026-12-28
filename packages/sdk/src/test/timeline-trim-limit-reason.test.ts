import {expect, test} from 'bun:test';
import {getTimelineTrimLimitReason} from '../timeline-trim-limit-reason';

test('getTimelineTrimLimitReason returns null when the value has no finite limit', () => {
	expect(
		getTimelineTrimLimitReason(Infinity, [[Infinity, 'composition-edge']]),
	).toBeNull();
});

test('getTimelineTrimLimitReason still matches finite limits', () => {
	expect(getTimelineTrimLimitReason(100, [[100, 'composition-edge']])).toBe(
		'composition-edge',
	);
});
