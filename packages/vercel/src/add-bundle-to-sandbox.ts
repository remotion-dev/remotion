import {readdir, readFile} from 'fs/promises';
import path from 'path';
import type {Sandbox} from '@vercel/sandbox';
import {rethrowSandboxError} from './internals/format-sandbox-error';
import {REMOTION_SANDBOX_BUNDLE_DIR} from './internals/sandbox-paths';

export async function addBundleToSandbox({
	sandbox,
	bundleDir,
}: {
	sandbox: Sandbox;
	bundleDir: string;
}): Promise<void> {
	const bundleFiles: {path: string; content: Uint8Array}[] = [];
	const directories: string[] = [];

	async function readDirRecursive(localDir: string, sandboxDir: string) {
		directories.push(sandboxDir);
		const entries = await readdir(localDir, {withFileTypes: true});
		for (const entry of entries) {
			const localPath = path.join(localDir, entry.name);
			const sandboxPath = path.posix.join(sandboxDir, entry.name);
			if (entry.isDirectory()) {
				await readDirRecursive(localPath, sandboxPath);
			} else {
				const content = await readFile(localPath);
				bundleFiles.push({
					path: sandboxPath,
					content: new Uint8Array(
						content.buffer,
						content.byteOffset,
						content.byteLength,
					),
				});
			}
		}
	}

	await readDirRecursive(path.resolve(bundleDir), REMOTION_SANDBOX_BUNDLE_DIR);

	for (const sandboxPath of directories) {
		try {
			await sandbox.mkDir(sandboxPath);
		} catch (error) {
			rethrowSandboxError({
				error,
				operation: 'create directory',
				sandboxPath,
			});
		}
	}

	try {
		await sandbox.writeFiles(bundleFiles);
	} catch (error) {
		rethrowSandboxError({
			error,
			operation: `upload ${bundleFiles.length} bundle file(s) to "${REMOTION_SANDBOX_BUNDLE_DIR}"`,
		});
	}
}
