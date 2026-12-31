import {unlinkSync} from 'node:fs';

for (const pattern of [
	'packages/*.tsbuildinfo',
	'packages/*/*.tsbuildinfo',
	'packages/*/dist/*.tsbuildinfo',
]) {
	for (const file of new Bun.Glob(pattern).scanSync()) {
		unlinkSync(file);
	}
}
