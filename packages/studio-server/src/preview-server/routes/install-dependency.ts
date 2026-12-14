import {execFileSync, spawn} from 'node:child_process';
import type {LogLevel} from '@remotion/renderer';
import {RenderInternals} from '@remotion/renderer';
import {
	extraPackages,
	isValidPackageName,
	type InstallPackageRequest,
	type InstallPackageResponse,
	type PackageInstallSpec,
} from '@remotion/studio-shared';
import {VERSION} from 'remotion/version';
import {getLocalPackageOverride} from '../../helpers/get-local-package-override';
import {getInstallCommand} from '../../helpers/install-command';
import {getPackageManagerSpawnOptions} from '../../helpers/package-manager-spawn-options';
import type {ApiHandler} from '../api-types';
import {getPackageManager, lockFilePaths} from '../get-package-manager';

const getExtraPackageVersion = (packageName: string): string | null => {
	const pkg = extraPackages.find((p) => p.name === packageName);
	return pkg ? pkg.version : null;
};

export const getPackageInstallSpec = (
	dependency: PackageInstallSpec,
): string => {
	const {name, version} = dependency;
	if (name === 'remotion' || name.startsWith('@remotion/'))
		return `${name}@${VERSION}`;
	if (version !== null) return `${name}@${version}`;
	const extraVersion = getExtraPackageVersion(name);
	return extraVersion === null ? name : `${name}@${extraVersion}`;
};

export const installPackageDependencies = async ({
	logLevel,
	remotionRoot,
	dependencies,
	packageManager,
	invalidateBundle,
}: {
	readonly logLevel: LogLevel;
	readonly remotionRoot: string;
	readonly dependencies: readonly PackageInstallSpec[];
	readonly packageManager: string | null;
	readonly invalidateBundle: (() => Promise<void>) | null;
}): Promise<void> => {
	for (const dependency of dependencies) {
		if (!isValidPackageName(dependency.name)) {
			return Promise.reject(
				new Error(
					`Package name ${JSON.stringify(dependency.name)} is invalid.`,
				),
			);
		}

		if (
			dependency.version !== null &&
			!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(
				dependency.version,
			)
		) {
			return Promise.reject(
				new Error(
					`Package version ${JSON.stringify(dependency.version)} is invalid.`,
				),
			);
		}
	}

	const manager = getPackageManager({
		remotionRoot,
		packageManager: packageManager ?? undefined,
		dirUp: 0,
		logLevel,
	});
	if (manager === 'unknown') {
		throw new Error(
			`No lockfile was found in your project (one of ${lockFilePaths.map((p) => p.path).join(', ')}). Install dependencies using your favorite manager!`,
		);
	}

	// vlt skips lifecycle scripts by default, but has no --ignore-scripts flag.
	const additionalArgs = [
		manager.manager === 'vlt' ? '--allow-scripts=:not(*)' : '--ignore-scripts',
	];
	if (manager.manager === 'yarn') {
		const version = execFileSync('yarn', ['--version'], {
			...getPackageManagerSpawnOptions(),
			cwd: remotionRoot,
			encoding: 'utf8',
			timeout: 10_000,
		}).trim();
		if (!/^1\./.test(version)) {
			additionalArgs[0] = '--mode=skip-build';
		}
	}

	const packagesWithVersions = dependencies.map((dependency) => {
		const localPackageOverride = getLocalPackageOverride({
			remotionRoot,
			packageName: dependency.name,
		});
		return localPackageOverride === null
			? getPackageInstallSpec(dependency)
			: `${dependency.name}@${localPackageOverride}`;
	});
	const command = getInstallCommand({
		manager: manager.manager,
		packages: packagesWithVersions,
		version: '',
		additionalArgs,
	});
	RenderInternals.Log.info(
		{indent: false, logLevel},
		RenderInternals.chalk.gray(`╭─  ${manager.manager} ${command.join(' ')}`),
	);
	const time = Date.now();
	try {
		await new Promise<void>((resolve, reject) => {
			const cmd = spawn(manager.manager, command, {
				...getPackageManagerSpawnOptions(),
				cwd: remotionRoot,
				env: {
					...process.env,
					YARN_ENABLE_SCRIPTS: 'false',
				},
			});
			let stderr = '';
			cmd.on('error', reject);
			cmd.stdout.on('data', (d: Buffer) =>
				d
					.toString()
					.trim()
					.split('\n')
					.forEach((line) =>
						RenderInternals.Log.info({indent: true, logLevel}, line),
					),
			);
			cmd.stderr.on('data', (data: Buffer) => {
				stderr += data.toString();
			});
			cmd.on('close', (code, signal) => {
				if (code === 0) {
					resolve();
					return;
				}

				const packageManagerError = stderr.trim();
				reject(
					new Error(
						packageManagerError.length > 0
							? `Package installation failed:\n${packageManagerError}`
							: `Package installation failed: Command exited with code ${code} and signal ${signal}`,
					),
				);
			});
		});
		await invalidateBundle?.();
		RenderInternals.Log.info(
			{indent: false, logLevel},
			RenderInternals.chalk.gray('╰─ '),
			`Done in ${Date.now() - time}ms`,
		);
	} catch (err) {
		RenderInternals.Log.info(
			{indent: false, logLevel},
			RenderInternals.chalk.gray('╰─ '),
			RenderInternals.chalk.red(`Errored in ${Date.now() - time}ms`),
		);
		return Promise.reject(err);
	}
};

export const handleInstallPackage = async ({
	logLevel,
	remotionRoot,
	input: {dependencies},
	invalidateBundle,
}: Parameters<ApiHandler<InstallPackageRequest, InstallPackageResponse>>[0] & {
	readonly invalidateBundle: () => Promise<void>;
}): Promise<InstallPackageResponse> => {
	await installPackageDependencies({
		logLevel,
		remotionRoot,
		dependencies,
		packageManager: null,
		invalidateBundle,
	});
	return {};
};
