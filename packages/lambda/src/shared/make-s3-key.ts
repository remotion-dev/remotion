import path from 'node:path';
import {toPosixPath} from './to-posix-path';

export const makeS3Key = (folder: string, dir: string, filePath: string) => {
	return `${folder}/${toPosixPath(path.relative(dir, filePath))}`;
};
