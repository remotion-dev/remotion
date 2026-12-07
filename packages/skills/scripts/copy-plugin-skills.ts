import {
	cpSync,
	lstatSync,
	readdirSync,
	readFileSync,
	realpathSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import path from 'node:path';
import {removeCrossSkillLinksFromMarkdown} from './prepare-embedded-skills';

// Standalone skills embed their siblings through directory symlinks. A plugin
// ships those siblings at the top level and can refer to them by skill name.
export const copyPluginSkills = (
	sourceRoot: string,
	outputRoot: string,
	include: (file: string) => boolean,
) => {
	const skillNames = readdirSync(sourceRoot).filter((name) =>
		statSync(path.join(sourceRoot, name)).isDirectory(),
	);
	const skillRoots = new Set(
		skillNames.map((name) => realpathSync(path.join(sourceRoot, name))),
	);
	for (const name of skillNames) {
		const source = path.join(sourceRoot, name);
		const dest = path.join(outputRoot, name);
		cpSync(source, dest, {
			recursive: true,
			dereference: true,
			filter: (file) =>
				include(file) &&
				!(
					file !== source &&
					lstatSync(file).isSymbolicLink() &&
					skillRoots.has(realpathSync(file))
				),
		});
		for (const file of readdirSync(dest, {recursive: true, encoding: 'utf8'})) {
			if (!file.endsWith('.md')) {
				continue;
			}

			const output = path.join(dest, file);
			const contents = readFileSync(output, 'utf8');
			const rewritten = removeCrossSkillLinksFromMarkdown({
				contents,
				file: path.join(source, file),
				skillRoot: source,
				resolveTarget: realpathSync,
			});
			if (contents !== rewritten) {
				writeFileSync(output, rewritten);
			}
		}
	}
};
