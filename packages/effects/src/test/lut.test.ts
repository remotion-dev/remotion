import {expect, test} from 'bun:test';
import {lut} from '../lut/index.js';
import {parseCubeLut} from '../lut/parse-cube-lut.js';

const IDENTITY_LUT = `\uFEFF# Identity LUT
TITLE "Identity #1"
LUT_3D_SIZE 2
DOMAIN_MIN -1 -0.5 0
DOMAIN_MAX 1 1.5 2

0 0 0 # black
1 0 0
0 1 0
1 1 0
0 0 1
1 0 1
0 1 1
1 1 1`;

test('parses a 3D Cube LUT', () => {
	const parsed = parseCubeLut(IDENTITY_LUT);

	expect(parsed.size).toBe(2);
	expect(parsed.domainMin).toEqual([-1, -0.5, 0]);
	expect(parsed.domainMax).toEqual([1, 1.5, 2]);
	expect(Array.from(parsed.data.slice(0, 8))).toEqual([0, 0, 0, 1, 1, 0, 0, 1]);
	expect(Array.from(parsed.data.slice(-8))).toEqual([0, 1, 1, 1, 1, 1, 1, 1]);
});

test('rejects unsupported 1D LUTs', () => {
	expect(() =>
		parseCubeLut(`LUT_1D_SIZE 2
0 0 0
1 1 1`),
	).toThrow('1D LUTs are not supported');
});

test('rejects malformed LUT sizes', () => {
	expect(() => parseCubeLut('LUT_3D_SIZE 1')).toThrow(
		'LUT_3D_SIZE must be an integer from 2 to 256',
	);
	expect(() => parseCubeLut('LUT_3D_SIZE 2.5')).toThrow(
		'LUT_3D_SIZE must be an integer from 2 to 256',
	);
});

test('rejects non-finite color values', () => {
	expect(() =>
		parseCubeLut(`LUT_3D_SIZE 2
0 0 NaN`),
	).toThrow('color row must contain only finite numbers');
});

test('rejects invalid domains', () => {
	expect(() =>
		parseCubeLut(`LUT_3D_SIZE 2
DOMAIN_MIN 0 0 0
DOMAIN_MAX 0 1 1`),
	).toThrow('DOMAIN_MIN must be smaller than DOMAIN_MAX for every channel');
});

test('rejects directives after color data', () => {
	expect(() =>
		parseCubeLut(`LUT_3D_SIZE 2
0 0 0
DOMAIN_MIN 0 0 0`),
	).toThrow('DOMAIN_MIN must appear before the color data');
});

test('rejects unknown directives', () => {
	expect(() => parseCubeLut('LUT_3D_SIZE 2\nFOO 1 2 3')).toThrow(
		'unsupported directive "FOO"',
	);
});

const IDENTITY_CONTENT = `LUT_3D_SIZE 2
0 0 0
1 0 0
0 1 0
1 1 0
0 0 1
1 0 1
0 1 1
1 1 1`;

const withFetch = async (
	implementation: (url: string) => Promise<Response>,
	callback: () => Promise<void>,
) => {
	const originalFetch = globalThis.fetch;
	globalThis.fetch = ((input: string) =>
		implementation(input)) as unknown as typeof fetch;
	try {
		await callback();
	} finally {
		globalThis.fetch = originalFetch;
	}
};

test('loads a LUT from a URL once and applies it synchronously afterwards', async () => {
	let requests = 0;
	await withFetch(
		() => {
			requests++;
			return Promise.resolve(new Response(IDENTITY_CONTENT));
		},
		async () => {
			const src = 'https://example.com/identity.cube';
			const effect = lut({src});
			const {prepare} = effect.definition;
			expect(effect.effectKey).toBe(`lut-src-${src}-disabled-false`);

			const loading = prepare?.(effect.params);
			expect(loading).toBeInstanceOf(Promise);
			expect(prepare?.(lut({src}).params)).toBe(loading);
			await loading;

			expect(prepare?.(effect.params)).toBeNull();
			expect(requests).toBe(1);
		},
	);
});

test('does not wait for inline LUT content', () => {
	const effect = lut({content: IDENTITY_CONTENT});
	expect(effect.definition.prepare?.(effect.params)).toBeNull();
});

test('reports a LUT URL that cannot be loaded', async () => {
	await withFetch(
		() => Promise.resolve(new Response('Not found', {status: 404})),
		async () => {
			const src = 'https://example.com/missing.cube';
			const effect = lut({src});
			await effect.definition.prepare?.(effect.params);
			expect(effect.definition.prepare?.(effect.params)).toBeNull();
			expect(() =>
				effect.definition.implementations?.webgl2?.apply({
					params: effect.params,
				} as Parameters<typeof effect.definition.apply>[0]),
			).toThrow(`Could not load the LUT from ${src}: HTTP status 404`);
		},
	);
});

test('retries a LUT URL after a failed attempt', async () => {
	let requests = 0;
	await withFetch(
		() => {
			requests++;
			return Promise.resolve(
				requests === 1
					? new Response('<!DOCTYPE html>')
					: new Response(IDENTITY_CONTENT),
			);
		},
		async () => {
			const src = 'https://example.com/retry.cube';
			const effect = lut({src});
			const apply = () =>
				effect.definition.implementations?.webgl2?.apply({
					params: effect.params,
				} as Parameters<typeof effect.definition.apply>[0]);

			await effect.definition.prepare?.(effect.params);
			expect(apply).toThrow(`Could not load the LUT from ${src}`);

			await effect.definition.prepare?.(effect.params);
			expect(effect.definition.prepare?.(effect.params)).toBeNull();
			expect(requests).toBe(2);
		},
	);
});

test('prefers src when content is also set', () => {
	const src = 'https://example.com/a.cube';
	expect(lut({content: IDENTITY_CONTENT, src} as never).effectKey).toBe(
		`lut-src-${src}-disabled-false`,
	);
	expect(() => lut({src: ''})).toThrow('"src" must be a non-empty string');
});
