import type {_Object} from '@aws-sdk/client-s3';
import {readDirectory} from './read-dir';

export const getS3DiffOperations = async ({
	objects,
	bundle,
	prefix,
	onProgress,
}: {
	objects: _Object[];
	bundle: string;
	prefix: string;
	onProgress: (bytes: number) => void;
}) => {
	let totalBytes = 0;
	const dir = readDirectory({
		dir: bundle,
		etags: {},
		originalDir: bundle,
		onProgress: (bytes) => {
			totalBytes += bytes;
			onProgress(totalBytes);
		},
	});

	// Remote keys are already canonical POSIX; do not rewrite them, as a
	// backslash may be a literal filename character on non-Windows systems.
	const getRelativeKey = (object: _Object): string =>
		object.Key?.substring(prefix.length + 1) as string;

	const filesOnS3ButNotLocal: _Object[] = [];
	for (const fileOnS3 of objects) {
		const key = getRelativeKey(fileOnS3);
		if (!dir[key]) {
			filesOnS3ButNotLocal.push(fileOnS3);
		}
	}

	const localFilesNotOnS3: string[] = [];
	for (const d of Object.keys(dir)) {
		let found: _Object | undefined;
		for (const o of objects) {
			const key = getRelativeKey(o);
			if (key === d && o.ETag === (await dir[d]())) {
				found = o;
				break;
			}
		}

		if (!found) {
			localFilesNotOnS3.push(d);
		}
	}

	const existing: string[] = [];
	for (const d of Object.keys(dir)) {
		for (const o of objects) {
			const key = getRelativeKey(o);
			if (key === d && o.ETag === (await dir[d]())) {
				existing.push(d);
				break;
			}
		}
	}

	return {
		toDelete: filesOnS3ButNotLocal,
		toUpload: localFilesNotOnS3,
		existingCount: existing.length,
	};
};
