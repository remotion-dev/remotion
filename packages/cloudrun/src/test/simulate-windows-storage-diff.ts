import {mock} from 'bun:test';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import type {File} from '@google-cloud/storage';
import {getEtagOfFile} from '../shared/get-etag';
import {getStorageDiffOperations} from '../shared/get-storage-operations';

// mock.module() replaces Node's path exports for the whole process and cannot
// be restored, so the test runner executes this file in a child process.
const actual = createRequire(import.meta.url)('node:path');
const posixRelative = actual.relative;
const prefix = 'sites/my-site';

const site = mkdtempSync(path.join(tmpdir(), 'cloudrun-site-'));
try {
	mkdirSync(path.join(site, 'public'));
	writeFileSync(path.join(site, 'index.html'), '<html></html>');
	writeFileSync(path.join(site, 'public', 'logo.png'), 'logo-bytes');

	const files: Array<[string, string]> = [
		['index.html', path.join(site, 'index.html')],
		['public/logo.png', path.join(site, 'public', 'logo.png')],
	];
	const objects = await Promise.all(
		files.map(async ([relativeName, absolutePath]) => {
			const hash = await getEtagOfFile(absolutePath);
			return {
				name: `${prefix}/${relativeName}`,
				metadata: {
					md5Hash: Buffer.from(hash, 'hex').toString('base64'),
				},
			};
		}),
	);

	const diff = async () => {
		const operations = await getStorageDiffOperations({
			objects: objects as File[],
			bundle: site,
			prefix,
		});
		return {
			toUpload: operations.toUpload,
			toDelete: operations.toDelete.map((file) => file.name),
			existingCount: operations.existingCount,
		};
	};

	const posix = await diff();

	const mocked = {
		...actual,
		sep: '\\',
		relative(from: string, to: string) {
			return posixRelative(from, to).split('/').join('\\');
		},
	};
	const mockedModule = {...mocked, default: mocked};
	mock.module('path', () => mockedModule);
	mock.module('node:path', () => mockedModule);

	const windows = await diff();
	process.stdout.write(JSON.stringify({posix, windows}));
} finally {
	rmSync(site, {recursive: true, force: true});
}
