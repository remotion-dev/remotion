import fs from 'node:fs';
import {join} from 'node:path';

export const cleanTmpDir = (scratchDirectory: string) => {
	for (const entry of fs.readdirSync(scratchDirectory)) {
		try {
			fs.rmSync(join(scratchDirectory, entry), {recursive: true, force: true});
		} catch {
			// Continue clearing the remaining scratch files.
		}
	}
};
