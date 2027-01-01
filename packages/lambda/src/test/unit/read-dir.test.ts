import {expect, test} from 'bun:test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {readDirectory} from '../../shared/read-dir';

let canCreateFileSymlinks = true;
const probeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'read-dir-probe-'));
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

test.skipIf(!canCreateFileSymlinks)(
	'readDirectory hashes file symbolic links',
	async () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'read-dir-file-'));
		try {
			const target = path.join(dir, 'target.txt');
			fs.writeFileSync(target, 'hello');
			const directLink = path.join(dir, 'link.txt');
			fs.symlinkSync(target, directLink, 'file');
			fs.symlinkSync(directLink, path.join(dir, 'chained-link.txt'), 'file');
			const etags = readDirectory({
				dir,
				originalDir: dir,
				etags: {},
				onProgress: () => {},
			});
			expect(await etags['link.txt']()).toBe(
				'"5d41402abc4b2a76b9719d911017c592"',
			);
			expect(await etags['chained-link.txt']()).toBe(
				'"5d41402abc4b2a76b9719d911017c592"',
			);
		} finally {
			fs.rmSync(dir, {recursive: true, force: true});
		}
	},
);

test('readDirectory rejects directory symbolic links', () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'read-dir-directory-'));
	try {
		const target = path.join(dir, 'target');
		fs.mkdirSync(target);
		const nested = path.join(dir, 'nested');
		fs.mkdirSync(nested);
		fs.symlinkSync(
			target,
			path.join(nested, 'link'),
			process.platform === 'win32' ? 'junction' : 'dir',
		);
		expect(() =>
			readDirectory({
				dir,
				originalDir: dir,
				etags: {},
				onProgress: () => {},
			}),
		).toThrow(
			`The directory ${dir} contains a symbolic link to a directory at nested/link. Directory symbolic links are not supported when deploying a site.`,
		);
	} finally {
		fs.rmSync(dir, {recursive: true, force: true});
	}
});

test.skipIf(!canCreateFileSymlinks)(
	'readDirectory rejects broken symbolic links and symbolic link cycles',
	() => {
		const brokenDir = fs.mkdtempSync(
			path.join(os.tmpdir(), 'read-dir-broken-'),
		);
		try {
			const nested = path.join(brokenDir, 'nested');
			fs.mkdirSync(nested);
			fs.symlinkSync(
				path.join(brokenDir, 'missing.txt'),
				path.join(nested, 'broken.txt'),
				'file',
			);
			let caughtBroken: unknown;
			try {
				readDirectory({
					dir: brokenDir,
					originalDir: brokenDir,
					etags: {},
					onProgress: () => {},
				});
			} catch (error) {
				caughtBroken = error;
			}

			expect(caughtBroken).toBeInstanceOf(Error);
			expect((caughtBroken as Error).message).toBe(
				`The directory ${brokenDir} contains a broken symbolic link at nested/broken.txt. Broken symbolic links are not supported when deploying a site.`,
			);
			expect(
				((caughtBroken as Error).cause as NodeJS.ErrnoException)?.code,
			).toBe('ENOENT');
		} finally {
			fs.rmSync(brokenDir, {recursive: true, force: true});
		}

		const notDirBrokenDir = fs.mkdtempSync(
			path.join(os.tmpdir(), 'read-dir-enotdir-'),
		);
		try {
			const regularFile = path.join(notDirBrokenDir, 'file.txt');
			fs.writeFileSync(regularFile, 'hello');
			const nested = path.join(notDirBrokenDir, 'nested');
			fs.mkdirSync(nested);
			fs.symlinkSync(
				path.join(regularFile, 'missing.txt'),
				path.join(nested, 'through-file.txt'),
				'file',
			);
			let caughtNotDir: unknown;
			try {
				readDirectory({
					dir: notDirBrokenDir,
					originalDir: notDirBrokenDir,
					etags: {},
					onProgress: () => {},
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
		} finally {
			fs.rmSync(notDirBrokenDir, {recursive: true, force: true});
		}

		const cycleDir = fs.mkdtempSync(path.join(os.tmpdir(), 'read-dir-cycle-'));
		try {
			const nested = path.join(cycleDir, 'nested');
			fs.mkdirSync(nested);
			const linkA = path.join(nested, 'cycle-a');
			const linkB = path.join(nested, 'cycle-b');
			fs.symlinkSync(linkB, linkA, 'file');
			fs.symlinkSync(linkA, linkB, 'file');
			let caughtCycle: unknown;
			try {
				readDirectory({
					dir: cycleDir,
					originalDir: cycleDir,
					etags: {},
					onProgress: () => {},
				});
			} catch (error) {
				caughtCycle = error;
			}

			expect(caughtCycle).toBeInstanceOf(Error);
			expect((caughtCycle as Error).message).toMatch(
				new RegExp(
					`^The directory ${cycleDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} contains a symbolic link cycle at nested/cycle-[ab]\\. Symbolic link cycles are not supported when deploying a site\\.$`,
				),
			);
			expect(
				((caughtCycle as Error).cause as NodeJS.ErrnoException)?.code,
			).toBe('ELOOP');
		} finally {
			fs.rmSync(cycleDir, {recursive: true, force: true});
		}
	},
);
