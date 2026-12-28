import type {Sandbox} from '@vercel/sandbox';
import {script as ensureBrowserScript} from '../generated/ensure-browser-script';
import {SANDBOX_DIR} from './sandbox-paths';

export async function installBrowser({
	sandbox,
	onProgress,
}: {
	sandbox: Sandbox;
	onProgress: (progress: number) => Promise<void>;
}): Promise<void> {
	await sandbox.writeFiles([
		{
			path: `${SANDBOX_DIR}/ensure-browser.mjs`,
			content: new TextEncoder().encode(ensureBrowserScript),
		},
	]);

	const ensureBrowserCmd = await sandbox.runCommand({
		cwd: SANDBOX_DIR,
		cmd: 'node',
		args: ['ensure-browser.mjs'],
		detached: true,
	});

	for await (const log of ensureBrowserCmd.logs()) {
		if (log.stream === 'stdout') {
			try {
				const message = JSON.parse(log.data);
				if (message.type === 'browser-progress') {
					await onProgress(message.percent ?? 0);
					continue;
				}
			} catch {
				// Not JSON, ignore
			}
		}
	}

	const ensureBrowserResult = await ensureBrowserCmd.wait();
	if (ensureBrowserResult.exitCode !== 0) {
		throw new Error(
			`ensure-browser failed: ${await ensureBrowserResult.stderr()} ${await ensureBrowserResult.stdout()}`,
		);
	}
}
