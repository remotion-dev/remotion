import * as fs from 'fs';
import * as path from 'path';
import {getEtagOfFile} from './get-etag';
import {toPosixPath} from './to-posix-path';

// Function to recursively read a directory and return a list of files
// with their etags and file names
export async function readDirectory({
	dir,
	etags,
	originalDir,
}: {
	dir: string;
	etags: {[key: string]: string};
	originalDir: string;
}) {
	const files = fs.readdirSync(dir);

	for (const file of files) {
		if (file.startsWith('.DS_Store')) continue;

		const filePath = path.join(dir, file);

		if (fs.lstatSync(filePath).isDirectory()) {
			etags = {
				...etags,
				...(await readDirectory({dir: filePath, etags, originalDir})),
			};
			continue;
		}

		const relative = toPosixPath(path.relative(originalDir, filePath));

		if (fs.lstatSync(filePath).isSymbolicLink()) {
			const realPath = fs.realpathSync(filePath);

			etags[relative] = await getEtagOfFile(realPath);
		} else {
			etags[relative] = await getEtagOfFile(filePath);
		}
	}

	// Return the list of files with their etags and file names
	return etags;
}
