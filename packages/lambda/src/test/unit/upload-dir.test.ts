import {afterEach, expect, spyOn, test} from 'bun:test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {S3Client} from '@aws-sdk/client-s3';
import {LambdaClientInternals} from '@remotion/lambda-client';
import {uploadDir} from '../../api/upload-dir';
import {streamToUint8Array} from '../mocks/mock-store';

let canCreateFileSymlinks = true;
const probeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'upload-dir-probe-'));
try {
	const target = path.join(probeDir, 'target.txt');
	fs.writeFileSync(target, 'hello');
	fs.symlinkSync(target, path.join(probeDir, 'link.txt'), 'file');
} catch (error) {
	if (
		process.platform !== 'win32' ||
		(error as NodeJS.ErrnoException).code !== 'EPERM'
	) {
		throw error;
	}

	canCreateFileSymlinks = false;
} finally {
	fs.rmSync(probeDir, {recursive: true, force: true});
}

const temporaryDirectories: string[] = [];

afterEach(() => {
	for (const directory of temporaryDirectories.splice(0)) {
		fs.rmSync(directory, {recursive: true, force: true});
	}
});

test.skipIf(!canCreateFileSymlinks)(
	'uploadDir uploads file symbolic links under their relative S3 keys',
	async () => {
		const externalDir = fs.mkdtempSync(
			path.join(os.tmpdir(), 'upload-dir-external-'),
		);
		const localDir = fs.mkdtempSync(
			path.join(os.tmpdir(), 'upload-dir-local-'),
		);
		temporaryDirectories.push(externalDir, localDir);

		const externalTarget = path.join(externalDir, 'target.txt');
		fs.writeFileSync(externalTarget, 'linked payload');
		const nestedDir = path.join(localDir, 'assets');
		fs.mkdirSync(nestedDir);
		const directLink = path.join(nestedDir, 'direct.txt');
		fs.symlinkSync(externalTarget, directLink, 'file');
		fs.symlinkSync(directLink, path.join(nestedDir, 'chained.txt'), 'file');

		const uploaded: Record<string, string> = {};
		const client = new S3Client({
			region: 'us-east-1',
			credentials: {accessKeyId: 'test', secretAccessKey: 'test'},
		});
		spyOn(client, 'send').mockImplementation((async (command: {
			input?: {Key?: string; Body?: NodeJS.ReadableStream | Uint8Array};
		}) => {
			const key = command.input?.Key;
			const body = command.input?.Body;
			if (key && body) {
				const bytes =
					body instanceof Uint8Array
						? body
						: await streamToUint8Array(body as never);
				uploaded[key] = new TextDecoder().decode(bytes);
			}

			return {ETag: '"etag"'};
		}) as never);
		const getS3ClientSpy = spyOn(
			LambdaClientInternals,
			'getS3Client',
		).mockImplementation(() => client);

		try {
			await uploadDir({
				bucket: 'remotionlambda-testing',
				region: 'us-east-1',
				localDir,
				keyPrefix: 'sites/my-site',
				onProgress: () => undefined,
				privacy: 'public',
				toUpload: ['assets/direct.txt', 'assets/chained.txt'],
				forcePathStyle: false,
				requestHandler: null,
			});
		} finally {
			getS3ClientSpy.mockRestore();
		}

		expect(uploaded).toEqual({
			'sites/my-site/assets/direct.txt': 'linked payload',
			'sites/my-site/assets/chained.txt': 'linked payload',
		});
	},
);

test('uploadDir rejects directory symbolic links before creating an S3 client', async () => {
	const localDir = fs.mkdtempSync(
		path.join(os.tmpdir(), 'upload-dir-dirlink-'),
	);
	temporaryDirectories.push(localDir);
	const targetDir = path.join(localDir, 'target');
	fs.mkdirSync(targetDir);
	const nestedDir = path.join(localDir, 'nested');
	fs.mkdirSync(nestedDir);
	fs.symlinkSync(
		targetDir,
		path.join(nestedDir, 'link'),
		process.platform === 'win32' ? 'junction' : 'dir',
	);

	let s3ClientCalls = 0;
	const getS3ClientSpy = spyOn(
		LambdaClientInternals,
		'getS3Client',
	).mockImplementation(() => {
		s3ClientCalls++;
		throw new Error('getS3Client must not be called');
	});

	try {
		await expect(
			uploadDir({
				bucket: 'remotionlambda-testing',
				region: 'us-east-1',
				localDir,
				keyPrefix: 'sites/my-site',
				onProgress: () => undefined,
				privacy: 'public',
				toUpload: ['nested/link'],
				forcePathStyle: false,
				requestHandler: null,
			}),
		).rejects.toThrow(
			`The directory ${localDir} contains a symbolic link to a directory at nested/link. Directory symbolic links are not supported when deploying a site.`,
		);
		expect(s3ClientCalls).toBe(0);
	} finally {
		getS3ClientSpy.mockRestore();
	}
});

test.skipIf(!canCreateFileSymlinks)(
	'uploadDir rejects broken symbolic links and symbolic link cycles before creating an S3 client',
	async () => {
		let s3ClientCalls = 0;
		const getS3ClientSpy = spyOn(
			LambdaClientInternals,
			'getS3Client',
		).mockImplementation(() => {
			s3ClientCalls++;
			throw new Error('getS3Client must not be called');
		});

		try {
			const brokenDir = fs.mkdtempSync(
				path.join(os.tmpdir(), 'upload-dir-broken-'),
			);
			temporaryDirectories.push(brokenDir);
			const brokenNested = path.join(brokenDir, 'nested');
			fs.mkdirSync(brokenNested);
			fs.symlinkSync(
				path.join(brokenDir, 'missing.txt'),
				path.join(brokenNested, 'broken.txt'),
				'file',
			);

			await expect(
				uploadDir({
					bucket: 'remotionlambda-testing',
					region: 'us-east-1',
					localDir: brokenDir,
					keyPrefix: 'sites/my-site',
					onProgress: () => undefined,
					privacy: 'public',
					toUpload: ['nested/broken.txt'],
					forcePathStyle: false,
					requestHandler: null,
				}),
			).rejects.toMatchObject({
				message: `The directory ${brokenDir} contains a broken symbolic link at nested/broken.txt. Broken symbolic links are not supported when deploying a site.`,
				cause: expect.objectContaining({code: 'ENOENT'}),
			});

			const notDirBrokenDir = fs.mkdtempSync(
				path.join(os.tmpdir(), 'upload-dir-enotdir-'),
			);
			temporaryDirectories.push(notDirBrokenDir);
			const regularFile = path.join(notDirBrokenDir, 'file.txt');
			fs.writeFileSync(regularFile, 'hello');
			const notDirNested = path.join(notDirBrokenDir, 'nested');
			fs.mkdirSync(notDirNested);
			fs.symlinkSync(
				path.join(regularFile, 'missing.txt'),
				path.join(notDirNested, 'through-file.txt'),
				'file',
			);

			let caughtNotDir: unknown;
			try {
				await uploadDir({
					bucket: 'remotionlambda-testing',
					region: 'us-east-1',
					localDir: notDirBrokenDir,
					keyPrefix: 'sites/my-site',
					onProgress: () => undefined,
					privacy: 'public',
					toUpload: ['nested/through-file.txt'],
					forcePathStyle: false,
					requestHandler: null,
				});
			} catch (error) {
				caughtNotDir = error;
			}

			expect(caughtNotDir).toBeInstanceOf(Error);
			expect((caughtNotDir as Error).message).toBe(
				`The directory ${notDirBrokenDir} contains a broken symbolic link at nested/through-file.txt. Broken symbolic links are not supported when deploying a site.`,
			);
			expect(['ENOENT', 'ENOTDIR']).toContain(
				((caughtNotDir as Error).cause as NodeJS.ErrnoException)?.code ?? '',
			);

			const cycleDir = fs.mkdtempSync(
				path.join(os.tmpdir(), 'upload-dir-cycle-'),
			);
			temporaryDirectories.push(cycleDir);
			const cycleNested = path.join(cycleDir, 'nested');
			fs.mkdirSync(cycleNested);
			const linkA = path.join(cycleNested, 'cycle-a');
			const linkB = path.join(cycleNested, 'cycle-b');
			fs.symlinkSync(linkB, linkA, 'file');
			fs.symlinkSync(linkA, linkB, 'file');

			await expect(
				uploadDir({
					bucket: 'remotionlambda-testing',
					region: 'us-east-1',
					localDir: cycleDir,
					keyPrefix: 'sites/my-site',
					onProgress: () => undefined,
					privacy: 'public',
					toUpload: ['nested/cycle-a'],
					forcePathStyle: false,
					requestHandler: null,
				}),
			).rejects.toMatchObject({
				message: expect.stringContaining(
					'Symbolic link cycles are not supported when deploying a site.',
				),
				cause: expect.objectContaining({code: 'ELOOP'}),
			});

			expect(s3ClientCalls).toBe(0);
		} finally {
			getS3ClientSpy.mockRestore();
		}
	},
);
