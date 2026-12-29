import type {Sandbox, SandboxArchitecture} from '@vercel/sandbox';
import {SANDBOX_DIR} from './sandbox-paths';

const amazonLinuxPackages = [
	'nss',
	'atk',
	'at-spi2-atk',
	'cups-libs',
	'libdrm',
	'libXcomposite',
	'libXdamage',
	'libXrandr',
	'mesa-libgbm',
	'alsa-lib',
	'pango',
	'gtk3',
	'patchelf',
	'zstd',
	'binutils',
];

const ubuntuPackages = [
	'libnss3',
	'libdbus-1-3',
	'libatk1.0-0t64',
	'libasound2t64',
	'libxrandr2',
	'libxkbcommon0',
	'libxfixes3',
	'libxcomposite1',
	'libxdamage1',
	'libgbm1',
	'libcups2t64',
	'libcairo2',
	'libpango-1.0-0',
	'libatk-bridge2.0-0t64',
	'fonts-liberation',
];

export async function installSystemDependencies({
	sandbox,
	architecture,
	onProgress,
}: {
	sandbox: Sandbox;
	architecture: SandboxArchitecture;
	onProgress: (progress: number) => Promise<void>;
}): Promise<void> {
	const sysInstallCmd = await sandbox.runCommand({
		cwd: SANDBOX_DIR,
		cmd: 'sudo',
		args:
			architecture === 'arm64'
				? [
						'bash',
						'-c',
						`apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ${ubuntuPackages.join(' ')}`,
					]
				: ['dnf', 'install', '-y', ...amazonLinuxPackages],
		detached: true,
	});

	// Approximate output from apt on Ubuntu and dnf on Amazon Linux.
	const expectedLines = architecture === 'arm64' ? 390 : 272;
	let sysInstallLineCount = 0;
	for await (const _log of sysInstallCmd.logs()) {
		sysInstallLineCount++;
		const stageProgress = Math.min(sysInstallLineCount / expectedLines, 1);
		await onProgress(stageProgress);
	}

	const sysInstallResult = await sysInstallCmd.wait();
	if (sysInstallResult.exitCode !== 0) {
		throw new Error(
			`System dependencies install failed: ${await sysInstallResult.stderr()}`,
		);
	}
}
