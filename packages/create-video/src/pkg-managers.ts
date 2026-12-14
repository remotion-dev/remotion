import {exec} from 'node:child_process';
import path from 'node:path';
import {Log} from './log';
import type {Template} from './templates';

export type PackageManager = 'npm' | 'yarn' | 'pnpm' | 'bun' | 'nub' | 'vlt';

const shouldUseBun = (): boolean => {
	if (
		process.env._?.endsWith('/bin/bun') ||
		process.env._?.endsWith('/bin/bunx')
	) {
		return true;
	}

	return false;
};

const shouldUseYarn = (): boolean => {
	return Boolean(
		process.env.npm_execpath?.includes('yarn.js') ||
		process.env.npm_config_user_agent?.includes('yarn'),
	);
};

const shouldUsePnpm = (): boolean => {
	if (__dirname.includes(path.join('.pnpm', 'create-video'))) {
		return true;
	}

	if (!process.env.npm_config_argv) {
		return false;
	}

	try {
		const conf = JSON.parse(process.env.npm_config_argv);
		return conf.remain[0] === 'dlx';
	} catch {
		return false;
	}
};

// vlx installs into <XDG data dir>/vlt/vlx/<name>-<hash>
export const isVlxCacheDir = (dir: string) =>
	/[\\/]vlt[\\/]vlx[\\/]create-video/.test(dir);

export const selectPackageManager = (): PackageManager => {
	if (process.env.npm_config_user_agent?.includes('nub/')) {
		return 'nub';
	}

	if (isVlxCacheDir(__dirname)) {
		return 'vlt';
	}

	if (shouldUseYarn()) {
		return 'yarn';
	}

	if (shouldUsePnpm()) {
		return 'pnpm';
	}

	if (shouldUseBun()) {
		return 'bun';
	}

	return 'npm';
};

export const getInstallCommand = (manager: PackageManager) => {
	if (manager === 'npm') {
		return `npm i --loglevel=error`;
	}

	if (manager === 'yarn') {
		return `yarn`;
	}

	if (manager === 'pnpm') {
		return `pnpm i`;
	}

	if (manager === 'bun') {
		return `bun install`;
	}

	if (manager === 'nub') {
		return `nub install`;
	}

	if (manager === 'vlt') {
		return `vlt install`;
	}

	throw new TypeError('unknown package manager');
};

const getStartCommand = (manager: PackageManager) => {
	if (manager === 'npm') {
		return `npm run dev`;
	}

	if (manager === 'yarn') {
		return `yarn dev`;
	}

	if (manager === 'pnpm') {
		return `pnpm run dev`;
	}

	if (manager === 'bun') {
		return `bun run dev`;
	}

	if (manager === 'nub') {
		return `nub run dev`;
	}

	if (manager === 'vlt') {
		return `vlt run dev`;
	}
};

export const getRunCommand = (manager: PackageManager) => {
	if (manager === 'npm') {
		return `npm run`;
	}

	if (manager === 'yarn') {
		return `yarn run`;
	}

	if (manager === 'pnpm') {
		return `pnpm run`;
	}

	if (manager === 'bun') {
		return `bun run`;
	}

	if (manager === 'nub') {
		return `nub run`;
	}

	if (manager === 'vlt') {
		return `vlt run`;
	}

	throw new TypeError('unknown package manager');
};

export const getRenderCommand = (manager: PackageManager) => {
	if (manager === 'npm') {
		return `npx remotion render`;
	}

	if (manager === 'yarn') {
		return `yarn remotion render`;
	}

	if (manager === 'pnpm') {
		return `pnpm exec remotion render`;
	}

	if (manager === 'bun') {
		return `bunx remotion render`;
	}

	if (manager === 'nub') {
		return `nubx remotion render`;
	}

	if (manager === 'vlt') {
		return `vlx -- remotion render`;
	}

	throw new TypeError('unknown package manager');
};

export const getUpgradeCommand = (manager: PackageManager) => {
	if (manager === 'npm') {
		return `npx remotion upgrade`;
	}

	if (manager === 'yarn') {
		return `yarn remotion upgrade`;
	}

	if (manager === 'pnpm') {
		return `pnpm exec remotion upgrade`;
	}

	if (manager === 'bun') {
		return `bunx remotion upgrade`;
	}

	if (manager === 'nub') {
		return `nubx remotion upgrade`;
	}

	if (manager === 'vlt') {
		return `vlx remotion upgrade`;
	}

	throw new TypeError('unknown package manager');
};

export const getDevCommand = (manager: PackageManager, template: Template) => {
	if (
		template.cliId === 'react-router' ||
		template.cliId === 'element-library' ||
		template.cliId === 'next'
	) {
		return `${getRunCommand(manager)} dev`;
	}

	return getStartCommand(manager);
};

export const getPackageManagerVersion = (
	manager: PackageManager,
): Promise<string> => {
	const cmd: string =
		manager === 'npm' ? 'npm -v --loglevel=error' : `${manager} -v`;

	return new Promise((resolve, reject) => {
		exec(cmd, (error, stdout, stderr) => {
			if (error) {
				reject(error);
				return;
			}

			if (stderr) {
				reject(stderr);
				return;
			}

			resolve(stdout.trim());
		});
	});
};

export const getPackageManagerVersionOrNull = async (
	manager: PackageManager,
): Promise<string | null> => {
	try {
		const version = await getPackageManagerVersion(manager);
		return version;
	} catch {
		Log.warn(`Could not determine the version of ${manager}.`);
		return null;
	}
};
