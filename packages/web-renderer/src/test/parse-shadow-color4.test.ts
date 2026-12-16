import {expect, test} from 'vitest';
import {parseShadowValues} from '../drawing/parse-shadow';
import {parseTextShadow} from '../drawing/text/parse-text-shadow';

test('parseShadowValues keeps CSS Color 4 colors out of shadow lengths', () => {
	const cases = [
		{
			input: 'rgb(0, 0, 0) 4px 6px 10px 0px',
			expected: {
				offsetX: 4,
				offsetY: 6,
				blurRadius: 10,
				spreadRadius: 0,
				color: 'rgb(0, 0, 0)',
			},
		},
		{
			input: 'oklch(0.7 0.15 240) 4px 6px 10px 0px',
			expected: {
				offsetX: 4,
				offsetY: 6,
				blurRadius: 10,
				spreadRadius: 0,
				color: 'oklch(0.7 0.15 240)',
			},
		},
		{
			input: 'color(display-p3 1 0.5 0) 4px 6px 10px 0px',
			expected: {
				offsetX: 4,
				offsetY: 6,
				blurRadius: 10,
				spreadRadius: 0,
				color: 'color(display-p3 1 0.5 0)',
			},
		},
		{
			input: 'lab(50 40 59.5) 2px 3px 4px',
			expected: {
				offsetX: 2,
				offsetY: 3,
				blurRadius: 4,
				spreadRadius: 0,
				color: 'lab(50 40 59.5)',
			},
		},
	] as const;

	for (const {input, expected} of cases) {
		expect(parseShadowValues(input), input).toEqual([expected]);
	}

	// text-shadow uses the same parser; this is the computed value from the issue.
	expect(parseTextShadow('lab(50 40 59.5) 2px 3px 4px')).toEqual([
		cases[3].expected,
	]);
});
