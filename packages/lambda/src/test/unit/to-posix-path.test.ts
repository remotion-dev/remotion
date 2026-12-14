import {expect, test} from 'bun:test';
import path from 'node:path';
import {toPosixPath} from '../../shared/to-posix-path';

test('toPosixPath converts Windows separators to POSIX separators', () => {
	expect(toPosixPath('assets\\chunk.js', '\\')).toBe('assets/chunk.js');
	expect(toPosixPath('assets\\nested\\chunk.js', '\\')).toBe(
		'assets/nested/chunk.js',
	);
});

test('toPosixPath uses the platform separator by default', () => {
	expect(toPosixPath('assets' + path.sep + 'chunk.js')).toBe('assets/chunk.js');
});

test('toPosixPath preserves backslashes when the separator is POSIX', () => {
	// A backslash is a valid filename character on non-Windows systems
	// and must not be treated as a path separator there.
	expect(toPosixPath('assets\\chunk.js', '/')).toBe('assets\\chunk.js');
});
