import {expect, test} from 'bun:test';
import {readFileSync} from 'node:fs';
import path from 'node:path';

test('the upgrade skill only upgrades project packages', () => {
	const upgradeSkill = readFileSync(
		path.join(
			__dirname,
			'..',
			'..',
			'..',
			'skills',
			'skills',
			'remotion-upgrade',
			'SKILL.md',
		),
		'utf8',
	);
	expect(upgradeSkill).toContain('npx remotion upgrade --skip-skills');
	expect(upgradeSkill).not.toMatch(/\bskills (?:update|add|install)\b/);
	expect(upgradeSkill).not.toMatch(/\bremotion upgrade(?! --skip-skills)/);
});
