import fs from 'node:fs';
import {join} from 'node:path';
import {LambdaClientInternals} from '@remotion/lambda-client';

export const deleteAllFilesInAFolderRecursively = (path: string) => {
	const files = fs.readdirSync(path);
	files.forEach((file) => {
		const filePath = join(path, file);
		try {
			// lstat: a symlink to a directory is removed, not followed out of the folder
			const stat = fs.lstatSync(filePath);
			if (stat.isDirectory()) {
				deleteAllFilesInAFolderRecursively(filePath);
			} else {
				fs.unlinkSync(filePath);
			}
		} catch {
			// Can fail if file was already deleted by cleanup. In that case
			// let's ignore it
		}
	});
	if (path !== '/tmp') {
		fs.rmSync(path, {recursive: true, force: true});
	}
};

// Lambda's /tmp is per-function scratch space. Never wipe a developer's /tmp.
export const deleteTmpDir = () => {
	if (!LambdaClientInternals.isInsideLambda()) {
		return;
	}

	deleteAllFilesInAFolderRecursively('/tmp');
};
