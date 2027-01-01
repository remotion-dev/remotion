import {mkdirSync} from 'node:fs';
import path from 'node:path';

type Rgb = readonly [number, number, number];

const LUT_3D_SIZE = 33;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
	mix(a[0], b[0], t),
	mix(a[1], b[1], t),
	mix(a[2], b[2], t),
];
const smoothstep = (edge0: number, edge1: number, value: number) => {
	const t = clamp01((value - edge0) / (edge1 - edge0));
	return t * t * (3 - 2 * t);
};

const toLinear = (value: number) =>
	value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
const toSrgb = (value: number) =>
	value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;

const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

const perChannel = (rgb: Rgb, fn: (value: number, channel: number) => number) =>
	[fn(rgb[0], 0), fn(rgb[1], 1), fn(rgb[2], 2)] as const;

const toOklab = (rgb: Rgb): Rgb => {
	const [r, g, b] = perChannel(rgb, (value) => toLinear(clamp01(value)));
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	return [
		0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
		0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
	];
};

const fromOklab = ([L, a, b]: Rgb): Rgb => {
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return perChannel(
		[
			4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
			-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
			-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
		],
		(value) => toSrgb(clamp01(value)),
	);
};

const contrast = (rgb: Rgb, amount: number, pivot = 0.45): Rgb =>
	perChannel(rgb, (raw) => {
		const value = clamp01(raw);
		return value < pivot
			? pivot * (value / pivot) ** amount
			: 1 - (1 - pivot) * ((1 - value) / (1 - pivot)) ** amount;
	});

const saturation = (rgb: Rgb, amount: number): Rgb => {
	const y = luma(rgb);
	return perChannel(rgb, (value) => y + (value - y) * amount);
};

const vibrance = (rgb: Rgb, amount: number): Rgb => {
	const max = Math.max(...rgb);
	const min = Math.min(...rgb);
	return saturation(rgb, 1 + amount * (1 - (max - min)));
};

const balance = (rgb: Rgb, gains: Rgb): Rgb => {
	const linear = perChannel(rgb, (value) => toLinear(clamp01(value)));
	const scaled = perChannel(linear, (value, channel) => value * gains[channel]);
	const normalize = luma(gains);
	return perChannel(scaled, (value) => toSrgb(clamp01(value / normalize)));
};

const splitTone = (
	rgb: Rgb,
	{
		shadows,
		highlights,
		amount,
	}: {readonly shadows: Rgb; readonly highlights: Rgb; readonly amount: number},
): Rgb => {
	const y = luma(rgb);
	const shadowWeight = (1 - smoothstep(0, 0.6, y)) * amount;
	const highlightWeight = smoothstep(0.4, 1, y) * amount;
	return perChannel(rgb, (value, channel) => {
		const shadowTint = shadows[channel] - luma(shadows);
		const highlightTint = highlights[channel] - luma(highlights);
		return value + shadowTint * shadowWeight + highlightTint * highlightWeight;
	});
};

const fade = (rgb: Rgb, black: Rgb, white: Rgb): Rgb =>
	perChannel(rgb, (value, channel) =>
		mix(black[channel], white[channel], clamp01(value)),
	);

const shoulder = (rgb: Rgb, start: number, strength: number): Rgb =>
	perChannel(rgb, (raw) => {
		const value = clamp01(raw);
		if (value <= start) {
			return value;
		}

		const t = (value - start) / (1 - start);
		return start + (1 - start) * (t - strength * t * t * (1 - t));
	});

const twoToneHues = (rgb: Rgb, hue: number, amount: number): Rgb => {
	const [L, a, b] = toOklab(rgb);
	const chroma = Math.hypot(a, b);
	const angle = Math.atan2(b, a);
	const target = (hue * Math.PI) / 180;
	const shifted = angle - (amount / 2) * Math.sin(2 * (angle - target));
	return fromOklab([L, chroma * Math.cos(shifted), chroma * Math.sin(shifted)]);
};

const hueSaturation = (
	rgb: Rgb,
	hue: number,
	width: number,
	amount: number,
): Rgb => {
	const [L, a, b] = toOklab(rgb);
	const angle = (Math.atan2(b, a) * 180) / Math.PI;
	const distance = Math.abs(((angle - hue + 540) % 360) - 180);
	const weight = 1 - smoothstep(0, width, distance);
	const scale = mix(1, amount, weight);
	return fromOklab([L, a * scale, b * scale]);
};

const monochrome = (rgb: Rgb, weights: Rgb): Rgb => {
	const total = weights[0] + weights[1] + weights[2];
	const linear = perChannel(rgb, (value) => toLinear(clamp01(value)));
	const gray = toSrgb(
		clamp01(
			(linear[0] * weights[0] +
				linear[1] * weights[1] +
				linear[2] * weights[2]) /
				total,
		),
	);
	return [gray, gray, gray];
};

const gamma = (rgb: Rgb, exponent: Rgb): Rgb =>
	perChannel(rgb, (value, channel) => clamp01(value) ** exponent[channel]);

const gain = (rgb: Rgb, amount: number): Rgb =>
	perChannel(rgb, (value) => value * amount);

type Look = {
	readonly slug: string;
	readonly title: string;
	readonly transform: (rgb: Rgb) => Rgb;
};

export const looks: readonly Look[] = [
	{
		slug: 'warm',
		title: 'Warm',
		transform: (input) => {
			let rgb = balance(input, [1.16, 1.0, 0.78]);
			rgb = splitTone(rgb, {
				shadows: [0.5, 0.42, 0.4],
				highlights: [1.0, 0.9, 0.72],
				amount: 0.1,
			});
			rgb = contrast(rgb, 1.08);
			rgb = vibrance(rgb, 0.12);
			return shoulder(rgb, 0.7, 0.35);
		},
	},
	{
		slug: 'cool',
		title: 'Cool',
		transform: (input) => {
			let rgb = balance(input, [0.88, 1.0, 1.17]);
			rgb = splitTone(rgb, {
				shadows: [0.3, 0.42, 0.56],
				highlights: [0.88, 0.96, 1.0],
				amount: 0.1,
			});
			rgb = contrast(rgb, 1.08);
			rgb = hueSaturation(rgb, 50, 70, 0.88);
			return saturation(rgb, 0.94);
		},
	},
	{
		slug: 'teal-orange',
		title: 'Teal and orange',
		transform: (input) => {
			let rgb = twoToneHues(input, 52, 0.55);
			rgb = splitTone(rgb, {
				shadows: [0.1, 0.42, 0.52],
				highlights: [1.0, 0.82, 0.6],
				amount: 0.2,
			});
			rgb = contrast(rgb, 1.16);
			rgb = hueSaturation(rgb, 225, 70, 1.15);
			return shoulder(rgb, 0.72, 0.3);
		},
	},
	{
		slug: 'film',
		title: 'Film',
		transform: (input) => {
			let rgb = contrast(input, 1.12, 0.42);
			rgb = fade(rgb, [0.035, 0.035, 0.045], [0.97, 0.965, 0.94]);
			rgb = splitTone(rgb, {
				shadows: [0.3, 0.42, 0.46],
				highlights: [1.0, 0.93, 0.76],
				amount: 0.1,
			});
			rgb = hueSaturation(rgb, 140, 60, 0.88);
			rgb = saturation(rgb, 0.92);
			return shoulder(rgb, 0.62, 0.5);
		},
	},
	{
		slug: 'matte',
		title: 'Matte',
		transform: (input) => {
			let rgb = contrast(input, 0.92);
			rgb = fade(rgb, [0.11, 0.115, 0.125], [0.94, 0.935, 0.92]);
			rgb = saturation(rgb, 0.8);
			return shoulder(rgb, 0.6, 0.4);
		},
	},
	{
		slug: 'high-contrast',
		title: 'High contrast',
		transform: (input) => {
			let rgb = contrast(input, 1.45, 0.46);
			rgb = vibrance(rgb, 0.15);
			return hueSaturation(rgb, 50, 50, 0.9);
		},
	},
	{
		slug: 'black-and-white',
		title: 'Black and white',
		transform: (input) => {
			const rgb = monochrome(input, [0.38, 0.52, 0.1]);
			return contrast(rgb, 1.28, 0.44);
		},
	},
	{
		slug: 'sepia',
		title: 'Sepia',
		transform: (input) => {
			let rgb = monochrome(input, [0.34, 0.54, 0.12]);
			rgb = contrast(rgb, 1.1);
			const y = rgb[0];
			const toned = mixRgb(
				mixRgb([0.09, 0.055, 0.03], [0.62, 0.46, 0.31], smoothstep(0, 0.55, y)),
				[0.99, 0.95, 0.84],
				smoothstep(0.4, 1, y),
			);
			return mixRgb(rgb, toned, 0.92);
		},
	},
	{
		slug: 'bleach-bypass',
		title: 'Bleach bypass',
		transform: (input) => {
			const y = luma(input);
			const overlaid = perChannel(input, (value) =>
				y < 0.5 ? 2 * value * y : 1 - 2 * (1 - value) * (1 - y),
			);
			let rgb = mixRgb(input, overlaid, 0.62);
			rgb = saturation(rgb, 0.52);
			rgb = splitTone(rgb, {
				shadows: [0.4, 0.46, 0.5],
				highlights: [0.96, 0.98, 1.0],
				amount: 0.06,
			});
			return shoulder(rgb, 0.7, 0.3);
		},
	},
	{
		slug: 'day-for-night',
		title: 'Day for night',
		transform: (input) => {
			let rgb = gamma(input, [1.5, 1.38, 1.18]);
			rgb = gain(rgb, 0.62);
			rgb = saturation(rgb, 0.5);
			rgb = balance(rgb, [0.66, 0.94, 1.32]);
			rgb = gain(rgb, 0.8);
			rgb = fade(rgb, [0.012, 0.02, 0.04], [0.74, 0.86, 1.0]);
			return contrast(rgb, 1.1, 0.25);
		},
	},
	{
		slug: 'vintage',
		title: 'Vintage',
		transform: (input) => {
			let rgb = balance(input, [1.08, 1.0, 0.86]);
			rgb = gamma(rgb, [0.96, 1.0, 1.08]);
			rgb = fade(rgb, [0.075, 0.07, 0.09], [0.97, 0.93, 0.82]);
			rgb = splitTone(rgb, {
				shadows: [0.34, 0.44, 0.4],
				highlights: [1.0, 0.9, 0.66],
				amount: 0.12,
			});
			rgb = saturation(rgb, 0.78);
			return shoulder(rgb, 0.6, 0.45);
		},
	},
	{
		slug: 'moody',
		title: 'Moody',
		transform: (input) => {
			let rgb = gamma(input, [1.2, 1.2, 1.2]);
			rgb = contrast(rgb, 1.18, 0.38);
			rgb = hueSaturation(rgb, 140, 70, 0.55);
			rgb = hueSaturation(rgb, 255, 60, 0.7);
			rgb = splitTone(rgb, {
				shadows: [0.26, 0.42, 0.42],
				highlights: [1.0, 0.9, 0.78],
				amount: 0.1,
			});
			rgb = saturation(rgb, 0.86);
			return fade(rgb, [0.03, 0.04, 0.045], [0.95, 0.94, 0.92]);
		},
	},
];

const toExportName = (slug: string) =>
	slug.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

const outDir = path.join(import.meta.dir, 'generated');
const srcOutDir = path.join(import.meta.dir, 'src', 'generated');
mkdirSync(outDir, {recursive: true});
mkdirSync(srcOutDir, {recursive: true});

for (const look of looks) {
	const lines = [
		`TITLE "Remotion ${look.title}"`,
		`# Generated by packages/luts/generate.ts in github.com/remotion-dev/remotion`,
		`LUT_3D_SIZE ${LUT_3D_SIZE}`,
		'',
	];
	// .cube files store red fastest, then green, then blue.
	for (let b = 0; b < LUT_3D_SIZE; b++) {
		for (let g = 0; g < LUT_3D_SIZE; g++) {
			for (let r = 0; r < LUT_3D_SIZE; r++) {
				const output = look.transform([
					r / (LUT_3D_SIZE - 1),
					g / (LUT_3D_SIZE - 1),
					b / (LUT_3D_SIZE - 1),
				]);
				lines.push(output.map((value) => clamp01(value).toFixed(5)).join(' '));
			}
		}
	}

	const cube = lines.join('\n') + '\n';
	const cubeFile = path.join(outDir, `${look.slug}.cube`);
	await Bun.write(cubeFile, cube);

	// @remotion/luts ships the .cube contents as strings so that rendering does
	// not fetch anything. src/index.ts re-exports the generated modules.
	const exportName = toExportName(look.slug);
	const moduleFile = path.join(srcOutDir, `${look.slug}.ts`);
	await Bun.write(
		moduleFile,
		`// Generated by packages/luts/generate.ts. Do not edit by hand.\nexport const ${exportName}: string = \`${cube}\`;\n`,
	);

	console.log(cubeFile);
	console.log(moduleFile);
}
