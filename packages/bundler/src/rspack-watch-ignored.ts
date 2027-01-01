import {realpathSync} from 'node:fs';
import path from 'node:path';

const ignoredDirectories = /(?:^|[\\/])(?:\.git|\.turbo|node_modules)[\\/]/;

export const isRspackWatchPathIgnored = (filePath: string): boolean => {
	if (/(?:^|[\\/])(?:\.git|\.turbo)[\\/]/.test(filePath)) {
		return true;
	}

	if (!ignoredDirectories.test(filePath)) {
		return false;
	}

	let ancestor = filePath;
	while (true) {
		try {
			return ignoredDirectories.test(
				path.join(realpathSync(ancestor), path.relative(ancestor, filePath)),
			);
		} catch (error) {
			const {code} = error as NodeJS.ErrnoException;
			if (code !== 'ENOENT' && code !== 'ENOTDIR') {
				return true;
			}

			const parent = path.dirname(ancestor);
			if (parent === ancestor) {
				return true;
			}

			ancestor = parent;
		}
	}
};
