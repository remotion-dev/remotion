import {describe, expect, test} from 'bun:test';
import type {CanUpdateSequencePropStatusKeyframed} from 'remotion';
import {
	formatValueForClipboard,
	getPropValueAtFrame,
} from '../components/Timeline/get-copy-value-menu-item';

const keyframed: CanUpdateSequencePropStatusKeyframed = {
	status: 'keyframed',
	keyframeSyntax: 'expression',
	interpolationFunction: 'interpolate',
	keyframeDisplayOffsetAdjustment: null,
	keyframes: [
		{frame: 0, value: 0},
		{frame: 10, value: 1},
	],
	easing: [{type: 'linear'}],
	clamping: {left: 'clamp', right: 'clamp'},
	posterize: undefined,
	output: undefined,
};

const at = (
	options: Partial<Parameters<typeof getPropValueAtFrame>[0]> &
		Pick<Parameters<typeof getPropValueAtFrame>[0], 'propStatus'>,
) =>
	getPropValueAtFrame({
		dragOverrideValue: undefined,
		defaultValue: undefined,
		runtimeValue: undefined,
		displayFrame: 0,
		keyframeDisplayOffset: 0,
		keyframePlaybackRate: 1,
		...options,
	});

describe('getPropValueAtFrame()', () => {
	test('returns the value in code without rounding it', () => {
		expect(
			at({
				propStatus: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: 0.802814814814815,
				},
			}),
		).toBe(0.802814814814815);
	});

	test('falls back to the default value', () => {
		expect(
			at({
				propStatus: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: undefined,
				},
				defaultValue: 1,
			}),
		).toBe(1);
	});

	test('prefers a pending drag over the value in code', () => {
		expect(
			at({
				propStatus: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: 1,
				},
				dragOverrideValue: {type: 'static', value: 2},
			}),
		).toBe(2);
	});

	test('interpolates a keyframed value at the current frame', () => {
		expect(at({propStatus: keyframed, displayFrame: 5})).toBe(0.5);
		expect(
			at({propStatus: keyframed, displayFrame: 15, keyframeDisplayOffset: 10}),
		).toBe(0.5);
	});

	test('applies the offset of keyframes that are shifted in code', () => {
		expect(
			at({
				propStatus: {...keyframed, keyframeDisplayOffsetAdjustment: 10},
				displayFrame: 15,
			}),
		).toBe(0.5);
	});

	test('returns the runtime value of a computed prop', () => {
		expect(at({propStatus: {status: 'computed'}, runtimeValue: 'red'})).toBe(
			'red',
		);
	});
});

describe('formatValueForClipboard()', () => {
	test('copies strings without quotes', () => {
		expect(formatValueForClipboard('#ff0000')).toBe('#ff0000');
	});

	test('serializes numbers, booleans and objects as JSON', () => {
		expect(formatValueForClipboard(0.5)).toBe('0.5');
		expect(formatValueForClipboard(false)).toBe('false');
		expect(formatValueForClipboard({x: 1, y: 2})).toBe('{"x":1,"y":2}');
	});

	test('has nothing to copy for undefined', () => {
		expect(formatValueForClipboard(undefined)).toBeNull();
	});
});
