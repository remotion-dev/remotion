import {afterEach, expect, test} from 'bun:test';
import {mkdir, mkdtemp, rm, truncate, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import type {_Object} from '@aws-sdk/client-s3';
import {getEtagOfFile} from '../../shared/get-etag';
import {getS3DiffOperations} from '../../shared/get-s3-operations';
import {multipartUploadPartSize} from '../../shared/multipart-upload-part-size';

let temporaryDirectory: string | null = null;

afterEach(async () => {
	if (temporaryDirectory) {
		await rm(temporaryDirectory, {recursive: true});
		temporaryDirectory = null;
	}
});

const createZeroFilledFile = async (size: number) => {
	temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'remotion-etag-'));
	const file = path.join(temporaryDirectory, 'asset.bin');
	await writeFile(file, '');
	await truncate(file, size);
	return file;
};

test('calculates a single-part ETag at the multipart part-size boundary', async () => {
	const file = await createZeroFilledFile(multipartUploadPartSize);
	const getEtag = getEtagOfFile(file, () => undefined);

	expect(await getEtag()).toBe('"ec8bb3b24d5b0f1b5bdf8c8f0f541ee6"');
});

test('recognizes an unchanged file above the multipart part-size boundary', async () => {
	await createZeroFilledFile(multipartUploadPartSize + 1);
	const etag = '"60dc0dd5b9a5166cb9ea548998a4ccf4-2"';
	const objects: _Object[] = [{Key: 'sites/test/asset.bin', ETag: etag}];

	const operations = await getS3DiffOperations({
		objects,
		bundle: temporaryDirectory as string,
		prefix: 'sites/test',
		onProgress: () => undefined,
	});

	expect(operations).toEqual({
		toDelete: [],
		toUpload: [],
		existingCount: 1,
	});
});

test('recognizes an unchanged nested asset by its POSIX S3 key', async () => {
	temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'remotion-etag-'));
	const assetsDirectory = path.join(temporaryDirectory, 'assets');
	await mkdir(assetsDirectory, {recursive: true});
	const file = path.join(assetsDirectory, 'chunk.js');
	await writeFile(file, 'console.log("chunk");\n');
	const etag = await getEtagOfFile(file, () => undefined)();
	const objects: _Object[] = [{Key: 'sites/test/assets/chunk.js', ETag: etag}];

	const operations = await getS3DiffOperations({
		objects,
		bundle: temporaryDirectory as string,
		prefix: 'sites/test',
		onProgress: () => undefined,
	});

	expect(operations).toEqual({
		toDelete: [],
		toUpload: [],
		existingCount: 1,
	});
});

test('does not rewrite literal backslashes in remote S3 keys', async () => {
	temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'remotion-etag-'));
	const assetsDirectory = path.join(temporaryDirectory, 'assets');
	await mkdir(assetsDirectory, {recursive: true});
	const file = path.join(assetsDirectory, 'chunk.js');
	await writeFile(file, 'console.log("chunk");\n');
	const etag = await getEtagOfFile(file, () => undefined)();
	const backslashObject: _Object = {
		Key: 'sites/test/assets\\chunk.js',
		ETag: etag,
	};
	const objects: _Object[] = [
		{Key: 'sites/test/assets/chunk.js', ETag: etag},
		backslashObject,
	];

	const operations = await getS3DiffOperations({
		objects,
		bundle: temporaryDirectory as string,
		prefix: 'sites/test',
		onProgress: () => undefined,
	});

	expect(operations).toEqual({
		toDelete: [backslashObject],
		toUpload: [],
		existingCount: 1,
	});
});
