import * as fs from 'node:fs';
import * as path from 'node:path';
import type {ReadDir} from '../functions/types';
import {getEtagOfFile} from './get-etag';
import {statSiteSymlinkSync} from './inspect-site-symlink';
import {toPosixPath} from './to-posix-path';

// Function to recursively read a directory and return a list of files
// with their etags and file names
export const readDirectory: ReadDir = ({
	dir,
	etags,
	originalDir,
	onProgress,
}) => {
	const files = fs.readdirSync(dir);

	for (const file of files) {
		if (file.startsWith('.DS_Store')) continue;

		const filePath = path.join(dir, file);
		const stat = fs.lstatSync(filePath);

		if (stat.isDirectory()) {
			etags = {
				...etags,
				...readDirectory({
					dir: filePath,
					etags,
					originalDir,
					onProgress,
				}),
			};
			continue;
		}

		const relative = toPosixPath(path.relative(originalDir, filePath));

		if (stat.isSymbolicLink()) {
			statSiteSymlinkSync({
				context: 'site',
				entryPath: filePath,
				rootDir: originalDir,
			});

			const realPath = fs.realpathSync(filePath);

			etags[relative] = getEtagOfFile(realPath, onProgress);
		} else {
			etags[relative] = getEtagOfFile(filePath, onProgress);
		}
	}

	// Return the list of files with their etags and file names
	return etags;
};
