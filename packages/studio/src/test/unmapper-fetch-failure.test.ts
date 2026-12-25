import {afterEach, expect, test} from 'bun:test';
import type {SomeStackFrame} from '@remotion/studio-shared';
import {unmap} from '../error-overlay/react-overlay/utils/unmapper';

const originalFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = originalFetch;
});

const mockFetch = (responses: Record<string, string>) => {
	globalThis.fetch = ((url: string) =>
		url in responses
			? Promise.resolve(new Response(responses[url]))
			: Promise.reject(
					new TypeError('Failed to fetch'),
				)) as unknown as typeof fetch;
};

const transpiledFrame = (fileName: string): SomeStackFrame => ({
	type: 'transpiled',
	frame: {
		columnNumber: 0,
		fileName,
		functionName: 'Root',
		lineNumber: 1,
	},
});

const bundle = 'http://localhost:3000/bundle.js';
const unreachable = 'webpack-internal:///cannot-symbolicate.js';
const bundleSource = 'throw 1;\n//# sourceMappingURL=bundle.js.map\n';
const sourceMap = JSON.stringify({
	version: 3,
	sources: ['src/Root.tsx'],
	sourcesContent: ['throw 1;'],
	names: [],
	mappings: 'AAAA',
});

test('unmap() keeps the mapped frames if another file cannot be fetched', async () => {
	mockFetch({[bundle]: bundleSource, [`${bundle}.map`]: sourceMap});

	const result = await unmap(
		[transpiledFrame(unreachable), transpiledFrame(bundle)],
		3,
	);

	expect(result.map((f) => f.originalFileName)).toEqual(['src/Root.tsx']);
});

test('unmap() rejects with the fetch error if no frame can be mapped', async () => {
	mockFetch({});

	await expect(unmap([transpiledFrame(unreachable)], 3)).rejects.toThrow(
		'Failed to fetch',
	);
});

test('unmap() rejects with the fetch error if only the source map cannot be fetched', async () => {
	mockFetch({[bundle]: bundleSource});

	await expect(unmap([transpiledFrame(bundle)], 3)).rejects.toThrow(
		'Failed to fetch',
	);
});

test('unmap() returns no frames if the files have no source map', async () => {
	mockFetch({[bundle]: 'throw 1;'});

	expect(await unmap([transpiledFrame(bundle)], 3)).toEqual([]);
	expect(await unmap([], 3)).toEqual([]);
});
