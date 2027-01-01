import {existsSync, mkdirSync, rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {copyPluginSkills} from '../skills/scripts/copy-plugin-skills';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const skillsOut = resolve(__dirname, 'skills');

const packagesSkillsDir = resolve(__dirname, '..', 'skills', 'skills');
if (existsSync(skillsOut)) {
	rmSync(skillsOut, {recursive: true});
}
mkdirSync(skillsOut, {recursive: true});

console.log('Building MiniMax Code plugin skills...\n');

if (existsSync(packagesSkillsDir)) {
	copyPluginSkills(
		packagesSkillsDir,
		skillsOut,
		(file) => !file.endsWith('.tsx'),
	);
} else {
	console.warn('Warning: packages/skills/skills/ not found');
}

console.log('\nDone! Skills assembled in packages/minimax-code-plugin/skills/');
