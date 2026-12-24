import type {Sandbox, SandboxArchitecture} from '@vercel/sandbox';
import {VERSION} from 'remotion/version';
import {SANDBOX_DIR} from './sandbox-paths';

export async function installJsDependencies({
	sandbox,
	architecture,
}: {
	sandbox: Sandbox;
	architecture: SandboxArchitecture;
}): Promise<void> {
	const arch = architecture === 'amd64' ? 'x64' : 'arm64';
	const installCmd = await sandbox.runCommand({
		cwd: SANDBOX_DIR,
		cmd: 'pnpm',
		args: [
			'i',
			`@remotion/renderer@${VERSION}`,
			`@remotion/compositor-linux-${arch}-gnu@${VERSION}`,
			`@vercel/blob`,
		],
		detached: true,
	});

	for await (const _log of installCmd.logs()) {
		// consume logs
	}

	const installResult = await installCmd.wait();
	if (installResult.exitCode !== 0) {
		throw new Error(`pnpm install failed: ${await installResult.stderr()}`);
	}
}
