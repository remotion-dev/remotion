import {expect, test} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import type {File} from '@google-cloud/storage';
import {getEtagOfFile} from '../shared/get-etag';
import {getStorageDiffOperations} from '../shared/get-storage-operations';

test('redeploying an unchanged nested asset does not upload or delete it under Windows separators', () => {
	const script = path.join(import.meta.dir, 'simulate-windows-storage-diff.ts');
	const result = spawnSync(process.execPath, [script], {
		encoding: 'utf8',
		timeout: 30_000,
	});
	if (result.status !== 0) {
		throw new Error(
			result.stderr || result.stdout || 'Windows separator simulation failed',
		);
	}

	expect(JSON.parse(result.stdout)).toEqual({
		posix: {
			toUpload: [],
			toDelete: [],
			existingCount: 2,
		},
		windows: {
			toUpload: [],
			toDelete: [],
			existingCount: 2,
		},
	});
});

// A backslash is a path separator on Windows, so this filename can only exist elsewhere.
test.skipIf(process.platform === 'win32')(
	'redeploying preserves backslashes that are filename characters',
	async () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'cloudrun-backslash-'));
		try {
			const filename = 'logo\\mark.png';
			const absolutePath = path.join(dir, filename);
			writeFileSync(absolutePath, 'logo-bytes');
			const hash = await getEtagOfFile(absolutePath);
			const prefix = 'sites/my-site';
			const operations = await getStorageDiffOperations({
				objects: [
					{
						name: `${prefix}/${filename}`,
						metadata: {
							md5Hash: Buffer.from(hash, 'hex').toString('base64'),
						},
					},
				] as File[],
				bundle: dir,
				prefix,
			});

			expect(operations.toUpload).toEqual([]);
			expect(operations.toDelete).toEqual([]);
			expect(operations.existingCount).toBe(1);
		} finally {
			rmSync(dir, {recursive: true, force: true});
		}
	},
);
