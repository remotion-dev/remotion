import {describe, expect, test} from 'vitest';
import {
	parseLinearGradient,
	resolveColorStops,
} from '../drawing/parse-linear-gradient';

const positions = (result: ReturnType<typeof parseLinearGradient>) =>
	resolveColorStops(result!.colorStops, 100).map((stop) => stop.position);
import '../symbol-dispose';

describe('parseLinearGradient', () => {
	test('should parse simple gradient with named colors', () => {
		const result = parseLinearGradient('linear-gradient(to right, red, blue)');
		expect(result).not.toBeNull();
		expect(result!.angle).toBe(90);
		expect(result!.colorStops).toHaveLength(2);
		expect(result!.colorStops[0].color).toBe('red');
		expect(positions(result)[0]).toBe(0);
		expect(result!.colorStops[1].color).toBe('blue');
		expect(positions(result)[1]).toBe(1);
	});

	test('should parse gradient with rgb() colors (browser format)', () => {
		const result = parseLinearGradient(
			'linear-gradient(to right, rgb(255, 0, 0), rgb(0, 0, 255))',
		);
		expect(result).not.toBeNull();
		expect(result!.angle).toBe(90);
		expect(result!.colorStops).toHaveLength(2);
		expect(result!.colorStops[0].color).toBe('rgb(255, 0, 0)');
		expect(result!.colorStops[1].color).toBe('rgb(0, 0, 255)');
	});

	test('should parse gradient with rgba() colors', () => {
		const result = parseLinearGradient(
			'linear-gradient(135deg, rgba(255, 0, 0, 0.5), rgba(0, 0, 255, 0.8))',
		);
		expect(result).not.toBeNull();
		expect(result!.angle).toBe(135);
		expect(result!.colorStops).toHaveLength(2);
		expect(result!.colorStops[0].color).toBe('rgba(255, 0, 0, 0.5)');
		expect(result!.colorStops[1].color).toBe('rgba(0, 0, 255, 0.8)');
	});

	test('should parse gradient without direction (defaults to 180deg)', () => {
		const result = parseLinearGradient(
			'linear-gradient(rgb(255, 255, 0), rgb(128, 0, 128))',
		);
		expect(result).not.toBeNull();
		expect(result!.angle).toBe(180);
		expect(result!.colorStops).toHaveLength(2);
	});

	test('should parse gradient with angle in degrees', () => {
		const result = parseLinearGradient(
			'linear-gradient(45deg, rgb(0, 128, 0), rgb(255, 165, 0))',
		);
		expect(result).not.toBeNull();
		expect(result!.angle).toBe(45);
		expect(result!.colorStops).toHaveLength(2);
	});

	test('should parse gradient with multiple color stops', () => {
		const result = parseLinearGradient(
			'linear-gradient(to right, rgb(255, 0, 0), rgb(255, 255, 0), rgb(0, 128, 0), rgb(0, 0, 255))',
		);
		expect(result).not.toBeNull();
		expect(result!.colorStops).toHaveLength(4);
		expect(positions(result)[0]).toBe(0);
		expect(positions(result)[1]).toBeCloseTo(0.333, 2);
		expect(positions(result)[2]).toBeCloseTo(0.667, 2);
		expect(positions(result)[3]).toBe(1);
	});

	test('should parse gradient with explicit positions', () => {
		const result = parseLinearGradient(
			'linear-gradient(to right, red 0%, yellow 50%, blue 100%)',
		);
		expect(result).not.toBeNull();
		expect(result!.colorStops).toHaveLength(3);
		expect(positions(result)[0]).toBe(0);
		expect(positions(result)[1]).toBe(0.5);
		expect(positions(result)[2]).toBe(1);
	});

	test('should parse "to bottom" direction', () => {
		const result = parseLinearGradient('linear-gradient(to bottom, red, blue)');
		expect(result).not.toBeNull();
		expect(result!.angle).toBe(180);
	});

	test('should parse "to top" direction', () => {
		const result = parseLinearGradient('linear-gradient(to top, red, blue)');
		expect(result).not.toBeNull();
		expect(result!.angle).toBe(0);
	});

	test('should parse "to left" direction', () => {
		const result = parseLinearGradient('linear-gradient(to left, red, blue)');
		expect(result).not.toBeNull();
		expect(result!.angle).toBe(270);
	});

	test('should parse "to bottom right" direction', () => {
		const result = parseLinearGradient(
			'linear-gradient(to bottom right, red, blue)',
		);
		expect(result).not.toBeNull();
		expect(result!.angle).toBe(135);
	});

	test('should parse hex colors', () => {
		const result = parseLinearGradient(
			'linear-gradient(90deg, #ff0000, #0000ff)',
		);
		expect(result).not.toBeNull();
		expect(result!.colorStops[0].color).toBe('#ff0000');
		expect(result!.colorStops[1].color).toBe('#0000ff');
	});

	test('should return null for invalid input', () => {
		expect(parseLinearGradient('none')).toBeNull();
		expect(parseLinearGradient('')).toBeNull();
		expect(parseLinearGradient('radial-gradient(red, blue)')).toBeNull();
	});
});

describe('premultiplied color stops', () => {
	const red = 'rgba(255, 0, 0, 0.5)';
	const blue = 'rgba(0, 0, 255, 0.5)';
	const faint = 'rgba(0, 0, 255, 0.25)';
	const gradient = (...stops: string[]) =>
		resolveColorStops(
			parseLinearGradient('linear-gradient(90deg, ' + stops.join(', ') + ')')!
				.colorStops,
			100,
		);
	test('checks adjacent stops beyond the first pair', () => {
		expect(gradient(red, blue, 'rgba(255, 0, 0, 0.25)')).toContainEqual({
			position: 0.75,
			color: `rgba(85, 0, 170, ${96 / 255})`,
		});
		expect(gradient(red, blue, faint)).toHaveLength(3);
	});
	test('leaves equal alpha, constant color and fully transparent endpoints unsplit', () => {
		expect(gradient(red, blue)).toHaveLength(2);
		expect(gradient(blue, faint)).toHaveLength(2);
		expect(gradient(red, 'rgba(0, 0, 255, 0)')).toHaveLength(2);
		expect(gradient(red, 'rgb(0, 0, 255)').length).toBeGreaterThan(2);
	});
});
