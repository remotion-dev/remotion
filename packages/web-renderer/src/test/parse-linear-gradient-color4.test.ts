import {expect, test} from 'vitest';
import {parseLinearGradient} from '../drawing/parse-linear-gradient';

test('parseLinearGradient supports CSS Color 4 color stops', () => {
	const oklchGradient = parseLinearGradient(
		'linear-gradient(to right, oklch(0.7 0.15 240) 0%, oklab(0.6 -0.1 0.1 / 0.5) 100%)',
	);
	expect(oklchGradient).toEqual({
		angle: 90,
		repeating: false,
		colorStops: [
			{color: 'oklch(0.7 0.15 240)', position: {value: 0, unit: '%'}},
			{color: 'oklab(0.6 -0.1 0.1 / 0.5)', position: {value: 100, unit: '%'}},
		],
	});

	const labAndColorFn = parseLinearGradient(
		'linear-gradient(45deg, lab(50% 40 59.5), lch(52.2% 72.2 50), color(display-p3 1 0.5 0))',
	);
	expect(labAndColorFn).toEqual({
		angle: 45,
		repeating: false,
		colorStops: [
			{color: 'lab(50% 40 59.5)', position: null},
			{color: 'lch(52.2% 72.2 50)', position: null},
			{color: 'color(display-p3 1 0.5 0)', position: null},
		],
	});

	expect(
		parseLinearGradient('linear-gradient(notacolor(1 2 3), also-invalid)'),
	).toBeNull();
});
