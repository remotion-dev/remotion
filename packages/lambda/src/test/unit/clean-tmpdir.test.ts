import {expect, test} from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {deleteAllFilesInAFolderRecursively} from '../../functions/helpers/clean-tmpdir';

test('cleanup removes a directory symlink without following it', () => {
	const fixture = fs.mkdtempSync(
		path.join(os.tmpdir(), 'remotion-clean-tmpdir-'),
	);
	const scratch = path.join(fixture, 'scratch');
	const outside = path.join(fixture, 'outside');
	try {
		fs.mkdirSync(path.join(scratch, 'nested'), {recursive: true});
		fs.mkdirSync(outside);
		fs.writeFileSync(path.join(scratch, 'file.txt'), 'scratch');
		fs.writeFileSync(path.join(scratch, 'nested', 'file.txt'), 'scratch');
		fs.writeFileSync(path.join(outside, 'keep.txt'), 'keep');
		// 'junction' lets the test create a directory link on Windows without admin rights
		fs.symlinkSync(
			outside,
			path.join(scratch, 'link-to-outside'),
			process.platform === 'win32' ? 'junction' : 'dir',
		);

		deleteAllFilesInAFolderRecursively(scratch);

		expect(fs.existsSync(scratch)).toBe(false);
		expect(fs.readFileSync(path.join(outside, 'keep.txt'), 'utf8')).toBe(
			'keep',
		);
	} finally {
		fs.rmSync(fixture, {recursive: true, force: true});
	}
});
