import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {
	existsSync,
	mkdtempSync,
	readFileSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {$} from 'bun';
import limit from 'p-limit';

const [action, dir, only, ...extra] = process.argv.slice(2);
if (
	!['upload', 'verify'].includes(action) ||
	!dir ||
	!path.isAbsolute(dir) ||
	(only !== undefined && action !== 'upload') ||
	extra.length
) {
	throw new Error(
		'Usage: stage.ts upload <absolute-pack-directory> [package] | verify <absolute-pack-directory>',
	);
}

const {
	commit,
	version,
	packages,
}: {
	commit: string;
	version: string;
	packages: Record<string, {file: string; integrity: string; shasum: string}>;
} = await Bun.file(path.join(dir, 'manifest.json')).json();
const tag = `remotion-release-${version.replaceAll('.', '-')}`;
const names = Object.keys(packages);
assert(
	names.length > 0 && (only === undefined || names.includes(only)),
	'Invalid package selection',
);
assert.equal((await $`git rev-parse HEAD`.text()).trim(), commit);
assert.equal(
	(await $`git rev-parse ${'v' + version + '^{commit}'}`.text()).trim(),
	commit,
);
assert.deepEqual(
	(await $`bun publish.ts --list`.text()).trim().split(/\r?\n/).sort(),
	[...names].sort(),
);
assert(
	(await $`npm config get registry`.cwd(dir).text()).trim() ===
		'https://registry.npmjs.org/',
	'Unexpected npm registry',
);
const scopedRegistry = (
	await $`npm config get @remotion:registry`.cwd(dir).text()
).trim();
assert(
	scopedRegistry === 'undefined' ||
		scopedRegistry === 'https://registry.npmjs.org/',
	'Unexpected @remotion registry',
);
const actor = (await $`npm whoami`.cwd(dir).text()).trim();
const staged: {
	packageName: string;
	version: string;
	id: string;
	status: string;
	actor: string;
	access: string;
	tag: string;
	shasum: string;
}[] = await $`npm stage list --prefer-online --json`.cwd(dir).json();
const run = limit(4);
const pending: string[] = [];
const upload: string[] = [];
const previous: Record<string, string> = {};
const previousFile = path.join(dir, 'previous.json');

await Promise.all(
	names.map((name) =>
		run(async () => {
			const {file, shasum, integrity} = packages[name];
			assert.equal(path.basename(file), file);
			assert(file.endsWith('.tgz'));
			const tarball = path.join(dir, file);
			const bytes = await Bun.file(tarball).bytes();
			assert.equal(
				'sha512-' + createHash('sha512').update(bytes).digest('base64'),
				integrity,
				name,
			);
			assert.equal(
				createHash('sha1').update(bytes).digest('hex'),
				shasum,
				name,
			);
			const receipt = tarball + '.json';
			const matches = staged.filter(
				(s) => s.packageName === name && s.version === version,
			);
			const info =
				await $`npm view ${name} dist-tags versions --prefer-online --json`
					.cwd(dir)
					.json();
			const tags = info['dist-tags'];
			assert(
				tags.latest && !tags[tag] && !info.versions.includes(version),
				'Check live version and tags for ' + name,
			);
			previous[name] = tags.latest;
			if (action === 'upload' && matches.length === 0) {
				assert(!existsSync(receipt), 'Reconcile previous upload for ' + name);
				if (only === undefined || only === name) {
					upload.push(name);
				}
				return;
			}
			assert.equal(matches.length, 1, 'Expected one stage for ' + name);
			const [item] = matches;
			const saved = (await Bun.file(receipt).json())[name];
			assert(
				item.actor === actor &&
					item.tag === tag &&
					item.access === 'public' &&
					item.shasum === shasum &&
					item.id === saved.stageId &&
					saved.shasum === shasum &&
					saved.integrity === integrity &&
					saved.version === version,
				'Stage mismatch for ' + name,
			);
			if (item.status === 'validating') {
				pending.push(name);
				return;
			}
			assert.equal(item.status, 'staged', name);
			if (action === 'verify') {
				const temp = mkdtempSync(path.join(tmpdir(), 'remotion-stage-'));
				try {
					await $`npm stage download ${item.id} --json`.cwd(temp).quiet();
					const downloaded = readdirSync(temp).filter((f) =>
						f.endsWith('.tgz'),
					);
					assert.equal(downloaded.length, 1, name);
					assert(
						readFileSync(path.join(temp, downloaded[0])).equals(bytes),
						'Stage download mismatch for ' + name,
					);
				} finally {
					rmSync(temp, {recursive: true, force: true});
				}
			}
		}),
	),
);

if (action === 'verify' || existsSync(previousFile)) {
	assert.deepEqual(
		await Bun.file(previousFile).json(),
		previous,
		'Previous latest tags changed',
	);
} else {
	assert(
		!staged.some((s) => names.includes(s.packageName) && s.version === version),
		'Missing original tag snapshot',
	);
	writeFileSync(previousFile, JSON.stringify(previous, null, 2), {flag: 'wx'});
}

if (action === 'verify') {
	if (pending.length) {
		throw new Error('Still validating: ' + pending.join(', '));
	}
	console.log(
		`Verified ${names.length} staged archives for ${actor}, ${version}, ${tag}`,
	);
} else {
	for (const name of upload) {
		const {file, integrity, shasum} = packages[name];
		const tarball = path.join(dir, file);
		const receipt = tarball + '.json';
		writeFileSync(receipt, '', {flag: 'wx'});
		const json =
			await $`npm stage publish ${tarball} --access=public --tag=${tag} --ignore-scripts --fetch-retries=0 --json`
				.cwd(dir)
				.text();
		writeFileSync(receipt, json);
		const saved = JSON.parse(json)[name];
		assert(
			saved.stageId &&
				saved.version === version &&
				saved.integrity === integrity &&
				saved.shasum === shasum,
			'Unexpected receipt for ' + name,
		);
		console.log('Staged ' + name + '@' + version);
	}
}
