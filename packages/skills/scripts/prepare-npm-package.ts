import {
	copyFileSync,
	cpSync,
	existsSync,
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import path from 'node:path';
import {prepareEmbeddedSkills} from './prepare-embedded-skills';

const root = path.resolve(import.meta.dir, '..');
const manifest = JSON.parse(
	readFileSync(path.join(root, 'package.json'), 'utf8'),
);
const destination = path.join(root, manifest.publishConfig.directory);
const skills = path.join(destination, 'skills');

rmSync(destination, {recursive: true, force: true});
mkdirSync(destination);
cpSync(path.join(root, 'skills'), skills, {recursive: true, dereference: true});
prepareEmbeddedSkills(skills);

copyFileSync(path.join(root, 'README.md'), path.join(destination, 'README.md'));
const packageLicense = path.join(root, 'LICENSE.md');
copyFileSync(
	existsSync(packageLicense)
		? packageLicense
		: path.resolve(root, '../../LICENSE.md'),
	path.join(destination, 'LICENSE.md'),
);

// The published package contains static skill files and has no install scripts.
delete manifest.scripts;
delete manifest.devDependencies;
delete manifest.publishConfig.directory;
writeFileSync(
	path.join(destination, 'package.json'),
	JSON.stringify(manifest, null, 2) + '\n',
);
