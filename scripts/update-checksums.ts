import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {unzipSync} from 'fflate';
import {format} from 'oxfmt';
import chrome from '../packages/chrome-compile/artifacts.json';
import {hostedWhisper} from '../packages/install-whisper-cpp/src/install-whisper-cpp';
import {
	REMOTION_CHROME_URLS,
	REMOTION_CHROME_VERSION,
} from '../packages/renderer/src/browser/chrome-version';

const {
	values: {check, 'whisper-sha256': expectedHash},
} = parseArgs({
	options: {
		check: {type: 'boolean'},
		'whisper-sha256': {type: 'string'},
	},
});
const packages = join(import.meta.dir, '../packages');
const page = join(packages, 'docs/docs/miscellaneous/checksums.mdx');
const whisperManifest = join(
	packages,
	'install-whisper-cpp/src/whisper-checksums.json',
);
const isHash = (value: string) =>
	typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

const platforms = {
	'mac-arm64': 'macOS (Apple silicon)',
	win64: 'Windows (x64)',
	linux64: 'Linux (x64)',
	'linux-arm64': 'Linux (arm64)',
	'amazon-linux2023-x64': 'Amazon Linux 2023 (x64)',
	'amazon-linux2023-arm64': 'Amazon Linux 2023 (arm64)',
} satisfies Record<keyof typeof REMOTION_CHROME_URLS, string>;

const defaults = new Set(chrome.defaultArtifacts);
const keys = Object.keys(platforms) as (keyof typeof platforms)[];
const chromeRows = keys.map((platform) => {
	const key = `output/chromium-headless-shell-${platform}.zip` as const;
	const artifact = chrome.artifacts[key];
	if (
		!defaults.delete(key) ||
		!artifact ||
		!isHash(artifact.sha256) ||
		artifact.url !== REMOTION_CHROME_URLS[platform]
	) {
		throw new Error(
			`Check ${key} in chrome-compile/artifacts.json against the renderer's chrome-version.ts`,
		);
	}

	return `| [${platforms[platform]}](${artifact.url}) | \`${artifact.sha256}\` |`;
});
if (defaults.size || chrome.defaultArtifacts.length !== chromeRows.length) {
	throw new Error(
		'The Chrome checksum table must cover every default artifact exactly once.',
	);
}

type WhisperManifest = typeof hostedWhisper & {
	sha256: string;
	files: Record<string, string>;
};

let whisper: WhisperManifest;
if (expectedHash !== undefined) {
	if (check || !isHash(expectedHash)) {
		throw new Error(
			'Use --whisper-sha256=<verified lowercase SHA-256> without --check.',
		);
	}

	// Only an explicit refresh downloads anything. Verify the ZIP before opening it.
	const response = await fetch(hostedWhisper.url);
	if (!response.ok) {
		throw new Error(
			`Could not fetch the whisper.cpp ZIP: HTTP ${response.status}`,
		);
	}

	const zip = new Uint8Array(await response.arrayBuffer());
	if (createHash('sha256').update(zip).digest('hex') !== expectedHash) {
		throw new Error('The whisper.cpp ZIP does not match the supplied SHA-256.');
	}

	const entries = unzipSync(zip);
	const files: Record<string, string> = {};
	for (const name of Object.keys(entries).sort()) {
		files[name] = createHash('sha256').update(entries[name]).digest('hex');
	}

	whisper = {...hostedWhisper, sha256: expectedHash, files};
} else {
	whisper = JSON.parse(readFileSync(whisperManifest, 'utf8'));
}

if (
	whisper.version !== hostedWhisper.version ||
	whisper.url !== hostedWhisper.url ||
	!isHash(whisper.sha256) ||
	!Object.keys(whisper.files).length
) {
	throw new Error(
		'Refresh the whisper.cpp manifest with bun run update-checksums --whisper-sha256=<verified SHA-256>.',
	);
}

const whisperRows = Object.entries(whisper.files).map(([name, hash]) => {
	if (!/^[\w.-]+\.(exe|dll)$/i.test(name) || !isHash(hash)) {
		throw new Error(`Unexpected whisper.cpp file or checksum: ${name}`);
	}

	return `| \`${name}\` | \`${hash}\` |`;
});

const original = readFileSync(page, 'utf8');
const sections = original.replaceAll('\r\n', '\n').split(/(?=^## )/m);
const replaceSection = async (title: string, content: string) => {
	const heading = `## ${title}\n`;
	const matching = sections.filter((section) => section.startsWith(heading));
	if (matching.length !== 1) {
		throw new Error(`Expected one "${title}" heading in ${page}`);
	}

	const index = sections.indexOf(matching[0]);
	const formatted = await format(page, content, {
		useTabs: false,
		printWidth: 300,
		embeddedLanguageFormatting: 'off',
	});
	if (formatted.errors.length) {
		throw new Error(JSON.stringify(formatted.errors));
	}

	sections[index] =
		heading +
		'\n' +
		formatted.code +
		(index === sections.length - 1 ? '' : '\n');
};

await replaceSection(
	'Chrome Headless Shell',
	`These hashes apply to the [Chrome Headless Shell](/docs/miscellaneous/chrome-headless-shell) ZIP files for \`${REMOTION_CHROME_VERSION}\` hosted on \`remotion.media\`.

| ZIP download | SHA-256 |
| --- | --- |
${chromeRows.join('\n')}`,
);

await replaceSection(
	'whisper.cpp',
	`On Windows, [\`installWhisperCpp()\`](/docs/install-whisper-cpp/install-whisper-cpp) downloads this ZIP for whisper.cpp \`${whisper.version}\`. For other versions, it downloads \`whisper-bin-x64.zip\` from [whisper.cpp releases on GitHub](https://github.com/ggml-org/whisper.cpp/releases). On macOS and Linux, the installer builds whisper.cpp from source.

| ZIP download | SHA-256 |
| --- | --- |
| [Windows (x64)](${whisper.url}) | \`${whisper.sha256}\` |

<details>
<summary>Files inside the ZIP</summary>

| File | SHA-256 |
| --- | --- |
${whisperRows.join('\n')}

</details>`,
);

const updated = sections
	.join('')
	.replaceAll('\n', original.includes('\r\n') ? '\r\n' : '\n');
if (check && updated !== original) {
	throw new Error(
		'Checksum documentation is stale. Run bun run update-checksums and commit the result.',
	);
}

if (expectedHash !== undefined) {
	const manifest = JSON.stringify(whisper, null, '\t') + '\n';
	writeFileSync(whisperManifest, manifest);
}

if (updated !== original) {
	writeFileSync(page, updated);
}

console.log(
	`Checksum documentation ${updated === original ? 'is up to date' : 'updated'}.`,
);
