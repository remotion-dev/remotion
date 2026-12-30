import {expect, test} from 'bun:test';
import {readFileSync} from 'fs';
import path from 'path';

test('Docs should reference the repository Bun version', () => {
	const root = path.join(__dirname, '..', '..', '..', '..');

	const version = JSON.parse(
		readFileSync(path.join(root, 'package.json'), 'utf-8'),
	).packageManager.split('@')[1];

	for (const file of ['contributing/index.mdx', 'bun.mdx']) {
		const contents = readFileSync(
			path.join(root, 'packages/docs/docs', file),
			'utf-8',
		);
		expect(contents, file).toContain(version);
	}
});
