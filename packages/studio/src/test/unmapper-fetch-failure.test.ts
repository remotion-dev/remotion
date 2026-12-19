import {afterEach, expect, test} from 'bun:test';
import {unmap} from '../error-overlay/react-overlay/utils/unmapper';

const originalFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = originalFetch;
});

test('unmap() skips frames whose file cannot be fetched', async () => {
	globalThis.fetch = (() =>
		Promise.reject(
			new TypeError('Failed to fetch'),
		)) as unknown as typeof fetch;

	const symbolicated = {
		originalColumnNumber: 1,
		originalFileName: 'src/Root.tsx',
		originalFunctionName: 'Root',
		originalLineNumber: 10,
		originalScriptCode: null,
	};

	const result = await unmap(
		[
			{
				type: 'transpiled',
				frame: {
					columnNumber: 23,
					fileName: 'http://localhost:3000/bundle.js',
					functionName: 'getFileContents',
					lineNumber: 27820,
				},
			},
			{type: 'symbolicated', frame: symbolicated},
		],
		3,
	);

	expect(result).toEqual([symbolicated]);
});
