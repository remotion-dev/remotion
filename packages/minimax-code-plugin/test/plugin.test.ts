import {expect, test} from 'bun:test';
import {
	existsSync,
	lstatSync,
	readdirSync,
	realpathSync,
	readFileSync,
	statSync,
} from 'node:fs';
import path from 'node:path';
import {removeCrossSkillLinksFromMarkdown} from '../../skills/scripts/prepare-embedded-skills';

const packageRoot = path.resolve(import.meta.dir, '..');
const canonicalSkillsRoot = path.resolve(packageRoot, '..', 'skills', 'skills');
const generatedSkillsRoot = path.join(packageRoot, 'skills');

const getDirectories = (directory: string) => {
	return readdirSync(directory)
		.filter((entry) => statSync(path.join(directory, entry)).isDirectory())
		.sort();
};

const getFiles = ({
	directory,
	expectNoSymlinks,
}: {
	directory: string;
	expectNoSymlinks: boolean;
}): string[] => {
	return readdirSync(directory)
		.sort()
		.flatMap((entry) => {
			const file = path.join(directory, entry);
			if (expectNoSymlinks) {
				expect(lstatSync(file).isSymbolicLink()).toBe(false);
			} else if (
				lstatSync(file).isSymbolicLink() &&
				statSync(file).isDirectory()
			) {
				return [];
			}

			if (statSync(file).isDirectory()) {
				return getFiles({directory: file, expectNoSymlinks});
			}

			return [file];
		});
};

test('manifest is valid', () => {
	const packageJson = JSON.parse(
		readFileSync(path.join(packageRoot, 'package.json'), 'utf-8'),
	) as Record<string, unknown>;
	const manifest = JSON.parse(
		readFileSync(
			path.join(packageRoot, '.minimax-plugin', 'plugin.json'),
			'utf-8',
		),
	) as Record<string, unknown>;

	expect(manifest.schemaVersion).toBe(1);
	expect(manifest.name).toBe('remotion');
	expect(manifest.version).toBe(packageJson.version);
	expect(manifest.icon).toBe('icon.png');
	expect(existsSync(path.join(packageRoot, 'icon.png'))).toBe(true);
	expect(manifest.mcpServers).toEqual(['remotion.mcp.json']);
	expect(
		JSON.parse(
			readFileSync(path.join(packageRoot, 'remotion.mcp.json'), 'utf-8'),
		),
	).toEqual({
		schemaVersion: 1,
		mcpServers: {
			remotion: {type: 'streamable-http', url: 'https://remotion.dev/mcp'},
		},
	});
	expect(existsSync(generatedSkillsRoot)).toBe(true);

	expect(manifest.skills).toEqual(
		getDirectories(generatedSkillsRoot).map(
			(skillName) => `skills/${skillName}/SKILL.md`,
		),
	);
});

test('generated skills match the canonical skills', () => {
	expect(getDirectories(generatedSkillsRoot)).toEqual(
		getDirectories(canonicalSkillsRoot),
	);

	const canonicalFiles = getFiles({
		directory: canonicalSkillsRoot,
		expectNoSymlinks: false,
	})
		.filter((file) => !file.endsWith('.tsx'))
		.map((file) => path.relative(canonicalSkillsRoot, file));
	const generatedFiles = getFiles({
		directory: generatedSkillsRoot,
		expectNoSymlinks: true,
	}).map((file) => path.relative(generatedSkillsRoot, file));

	expect(generatedFiles).toEqual(canonicalFiles.sort());

	for (const relativeFile of canonicalFiles) {
		const canonicalFile = path.join(canonicalSkillsRoot, relativeFile);
		const generatedFile = path.join(generatedSkillsRoot, relativeFile);
		if (relativeFile.endsWith('.md')) {
			const expectedContents = removeCrossSkillLinksFromMarkdown({
				contents: readFileSync(canonicalFile, 'utf-8'),
				file: canonicalFile,
				skillRoot: path.join(
					canonicalSkillsRoot,
					relativeFile.split(path.sep)[0] as string,
				),
				resolveTarget: realpathSync,
			});
			expect(readFileSync(generatedFile, 'utf-8')).toBe(expectedContents);
		} else {
			expect(readFileSync(generatedFile)).toEqual(readFileSync(canonicalFile));
		}
	}
});

test('the router and markup load the shared maps skill', () => {
	for (const parentSkill of ['remotion-best-practices', 'remotion-markup']) {
		const parent = path.join(generatedSkillsRoot, parentSkill);
		expect(readFileSync(path.join(parent, 'SKILL.md'), 'utf-8')).toContain(
			'Remotion Maps (`remotion-maps` skill)',
		);
		for (const skillName of getDirectories(generatedSkillsRoot)) {
			expect(existsSync(path.join(parent, skillName))).toBe(false);
		}
	}
	expect(
		existsSync(path.join(generatedSkillsRoot, 'remotion-maps', 'SKILL.md')),
	).toBe(true);
});
