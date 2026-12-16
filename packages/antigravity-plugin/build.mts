import {rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {copyPluginSkills} from '../skills/scripts/copy-plugin-skills';

const skillsOut = resolve(import.meta.dir, 'skills');
rmSync(skillsOut, {recursive: true, force: true});
copyPluginSkills(
	resolve(import.meta.dir, '..', 'skills', 'skills'),
	skillsOut,
	(file) => !file.endsWith('.tsx'),
);
