import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {
	copyFileSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {$} from 'bun';
import limit from 'p-limit';
import {FEATURED_TEMPLATES} from './packages/create-video/src/templates';
import {shouldReleasePackage} from './packages/studio-shared/src/release-package-policy';

const p = limit(4);
const args = process.argv.slice(2);
const listOnly = args.includes('--list');
const checkOnly = args.includes('--check');
const tagArg = args.find((arg) => arg.startsWith('--tag='));
const releaseTag = tagArg?.slice('--tag='.length) ?? null;
const onlyArg = args.find((arg) => arg.startsWith('--only='));
const onlyPackage = onlyArg?.slice('--only='.length) ?? null;
const packArg = args.find((arg) => arg.startsWith('--pack-to='));
const packTo = packArg?.slice('--pack-to='.length) ?? null;

if (
	args.some(
		(arg) =>
			arg !== '--list' &&
			arg !== '--check' &&
			arg !== packArg &&
			arg !== tagArg &&
			arg !== onlyArg,
	) ||
	(packTo !== null && (args.length !== 1 || !path.isAbsolute(packTo))) ||
	(listOnly && (checkOnly || releaseTag !== null || onlyPackage !== null)) ||
	(checkOnly && releaseTag !== null) ||
	(onlyPackage !== null && releaseTag === null && !checkOnly) ||
	releaseTag === '' ||
	onlyPackage === ''
) {
	throw new Error(
		'Usage: bun publish.ts [--list | --check [--only=<package>] | --pack-to=<absolute-new-directory> | --tag=<dist-tag> [--only=<package>]]',
	);
}

if (packTo !== null && existsSync(packTo)) {
	throw new Error(`Output directory already exists: ${packTo}`);
}

const releaseVersion = JSON.parse(
	readFileSync(
		path.join(process.cwd(), 'packages', 'core', 'package.json'),
		'utf-8',
	),
).version as string;

const dirs = readdirSync('packages')
	.filter((dir) =>
		lstatSync(path.join(process.cwd(), 'packages', dir)).isDirectory(),
	)
	.filter((dir) =>
		existsSync(path.join(process.cwd(), 'packages', dir, 'package.json')),
	);

const packagesToPublish: {
	dir: string;
	name: string;
	hasLicense: boolean;
	hasNativeTypescriptBuild: boolean;
	hasPrepublishOnly: boolean;
	packagePath: string;
}[] = [];
let foundOnlyPackage = false;

for (const dir of dirs) {
	const localTemplates = FEATURED_TEMPLATES.map(
		(t) => t.templateInMonorepo,
	).filter(Boolean) as string[];
	if (localTemplates.includes(dir)) {
		continue;
	}

	const packagePath = path.join(process.cwd(), 'packages', dir);
	const packageJsonPath = path.join(packagePath, 'package.json');
	const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf-8'));
	if (packageJson.private) {
		continue;
	}

	if (
		!shouldReleasePackage({
			packageName: packageJson.name,
			releaseVersion,
		})
	) {
		continue;
	}
	if (onlyPackage !== null && packageJson.name !== onlyPackage) {
		continue;
	}
	foundOnlyPackage = true;
	if (listOnly) {
		console.log(packageJson.name);
		continue;
	}

	packagesToPublish.push({
		dir,
		name: packageJson.name,
		hasLicense: packageJson.license === 'SEE LICENSE IN LICENSE.md',
		hasNativeTypescriptBuild: /\b(?:tsc|tsrs)\b/.test(
			packageJson.scripts?.make ?? '',
		),
		hasPrepublishOnly: typeof packageJson.scripts?.prepublishOnly === 'string',
		packagePath,
	});
}

if (onlyPackage !== null && !foundOnlyPackage) {
	throw new Error(`No releasable package named ${onlyPackage}`);
}

if (!listOnly) {
	const packedDir = mkdtempSync(path.join(tmpdir(), 'remotion-publish-'));
	const validatedTarballs = new Map<string, string>();

	try {
		const preflightResults = await Promise.allSettled(
			packagesToPublish.map(
				({
					dir,
					name,
					hasLicense,
					hasNativeTypescriptBuild,
					hasPrepublishOnly,
					packagePath,
				}) =>
					p(async () => {
						const licensePath = path.join(packagePath, 'LICENSE.md');
						const copiedLicense = hasLicense && !existsSync(licensePath);
						const stagingDir = path.join(packedDir, dir);
						mkdirSync(stagingDir);

						try {
							if (copiedLicense) {
								copyFileSync(
									path.join(process.cwd(), 'LICENSE.md'),
									licensePath,
								);
							}

							// Publishing a tarball skips prepublishOnly, so run it before packing.
							if (hasPrepublishOnly) {
								await $`bun run prepublishOnly`.cwd(packagePath);
							}

							// Only real releases pack the verified Windows binaries from the release tag.
							const signedDir =
								!checkOnly && name === '@remotion/compositor-win32-x64-msvc'
									? path.join(stagingDir, 'signed')
									: null;
							if (signedDir) {
								await $`python3 scripts/sign-windows.py stage-compositor --require-archive ${packagePath} ${signedDir}`;
								await $`bun pm pack --ignore-scripts --destination ${stagingDir} --quiet`.cwd(
									signedDir,
								);
							} else {
								await $`bun pm pack --destination ${stagingDir} --quiet`.cwd(
									packagePath,
								);
							}
							const tarballName = readdirSync(stagingDir).find((file) =>
								file.endsWith('.tgz'),
							);
							if (!tarballName) {
								throw new Error(`No tarball created for ${name}`);
							}

							const tarball = path.join(stagingDir, tarballName);
							await $`tar -xzf ${tarball} -C ${stagingDir}`.quiet();
							const packedPackagePath = path.join(stagingDir, 'package');
							if (signedDir) {
								await $`python3 scripts/sign-windows.py verify-compositor ${signedDir} ${packedPackagePath}`;
							}
							const packedPackageJson = JSON.parse(
								readFileSync(
									path.join(packedPackagePath, 'package.json'),
									'utf-8',
								),
							);
							if (
								packTo !== null &&
								(packedPackageJson.name !== name ||
									packedPackageJson.version !== releaseVersion)
							) {
								throw new Error(
									`Expected ${name}@${releaseVersion} in tarball`,
								);
							}

							if (
								hasLicense ||
								packedPackageJson.license === 'SEE LICENSE IN LICENSE.md'
							) {
								const packedLicensePath = path.join(
									packedPackagePath,
									'LICENSE.md',
								);
								if (
									!existsSync(packedLicensePath) ||
									!lstatSync(packedLicensePath).isFile() ||
									readFileSync(packedLicensePath, 'utf-8').trim().length === 0
								) {
									throw new Error(
										`Missing or empty LICENSE.md in ${name} tarball`,
									);
								}
							}

							if (hasNativeTypescriptBuild) {
								const distDir = path.join(packedPackagePath, 'dist');
								const jsFiles = existsSync(distDir)
									? readdirSync(distDir, {
											recursive: true,
											encoding: 'utf8',
										}).filter((file) => /\.(c|m)?js$/.test(file))
									: [];
								if (jsFiles.length === 0) {
									throw new Error(`No compiled JavaScript in ${name}`);
								}

								const emptyFiles = jsFiles.filter(
									(file) => statSync(path.join(distDir, file)).size === 0,
								);
								if (emptyFiles.length > 0) {
									throw new Error(
										`Empty compiled JavaScript in ${name}: ${emptyFiles.join(', ')}`,
									);
								}
							}

							validatedTarballs.set(name, tarball);
						} finally {
							if (copiedLicense) {
								rmSync(licensePath, {force: true});
							}
						}
					}),
			),
		);
		const preflightFailure = preflightResults.find(
			(result) => result.status === 'rejected',
		);
		if (preflightFailure?.status === 'rejected') {
			throw preflightFailure.reason;
		}

		if (checkOnly) {
			console.log(`Validated ${validatedTarballs.size} packages`);
		} else if (packTo !== null) {
			if (validatedTarballs.size !== packagesToPublish.length) {
				throw new Error('Duplicate release package names');
			}

			const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
				encoding: 'utf-8',
			}).trim();
			mkdirSync(packTo);
			const packages = Object.fromEntries(
				[...validatedTarballs]
					.sort(([a], [b]) => a.localeCompare(b))
					.map(([name, tarball]) => {
						const file = path.basename(tarball);
						const data = new Uint8Array(readFileSync(tarball));
						writeFileSync(path.join(packTo, file), data, {flag: 'wx'});
						const integrity =
							'sha512-' + createHash('sha512').update(data).digest('base64');
						const shasum = createHash('sha1').update(data).digest('hex');
						return [name, {file, integrity, shasum}];
					}),
			);
			writeFileSync(
				path.join(packTo, 'manifest.json'),
				JSON.stringify({commit, version: releaseVersion, packages}, null, 2) +
					'\n',
				{flag: 'wx'},
			);
			console.log(`Packed ${validatedTarballs.size} packages in ${packTo}`);
		} else {
			const publishResults = await Promise.allSettled(
				packagesToPublish.map(({name, packagePath}) =>
					p(async () => {
						const tarball = validatedTarballs.get(name);
						if (!tarball) {
							throw new Error(`No validated tarball for ${name}`);
						}

						if (releaseTag === null) {
							await $`bun publish ${tarball} --tolerate-republish`.cwd(
								packagePath,
							);
						} else {
							await $`bun publish ${tarball} --tag=${releaseTag}`.cwd(
								packagePath,
							);
						}
					}),
				),
			);
			const publishFailure = publishResults.find(
				(result) => result.status === 'rejected',
			);
			if (publishFailure?.status === 'rejected') {
				throw publishFailure.reason;
			}
		}
	} finally {
		rmSync(packedDir, {recursive: true, force: true});
	}
}
