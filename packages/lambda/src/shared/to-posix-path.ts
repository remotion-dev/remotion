import path from 'node:path';

/**
 * Converts a relative path to the canonical POSIX representation used
 * in S3 keys. Only the platform separator is replaced, so backslashes
 * that are valid filename characters on non-Windows systems are preserved.
 */
export const toPosixPath = (
	relativePath: string,
	separator: string = path.sep,
): string => {
	return relativePath.split(separator).join('/');
};
