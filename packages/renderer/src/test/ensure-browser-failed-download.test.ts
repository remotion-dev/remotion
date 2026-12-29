import {expect, test} from 'bun:test';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const workerPath = path.join(
	__dirname,
	'fixtures/ensure-browser-failed-download-worker.ts',
);

test(
	'A failed browser download rejects without an unhandled rejection',
	async () => {
		const temporaryDirectory = fs.mkdtempSync(
			path.join(os.tmpdir(), 'remotion-ensure-browser-fail-test-'),
		);
		const resultPath = path.join(temporaryDirectory, 'result.json');

		try {
			const exitCode = await new Promise<number | null>((resolve, reject) => {
				const child = spawn(process.execPath, [workerPath, resultPath], {
					stdio: 'inherit',
				});
				child.on('error', reject);
				child.on('exit', (code) => {
					resolve(code);
				});
			});

			expect(fs.existsSync(resultPath)).toBe(true);
			const result = JSON.parse(fs.readFileSync(resultPath, 'utf-8')) as {
				caughtMessage: string | null;
				unhandledRejections: string[];
				archiveExistsAfter: boolean;
				downloadFolderExists: boolean;
				workerError?: string;
			};

			expect(result.workerError).toBeUndefined();
			expect(exitCode).toBe(0);
			expect(result.caughtMessage).not.toBeNull();
			expect(result.downloadFolderExists).toBe(true);
			expect(result.archiveExistsAfter).toBe(false);
			expect(result.unhandledRejections).toEqual([]);
		} finally {
			fs.rmSync(temporaryDirectory, {recursive: true, force: true});
		}
	},
	{timeout: 15_000},
);
