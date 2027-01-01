import {expect, spyOn, test} from 'bun:test';
import {parseCLI} from 'vitest/node';
import {runBrowserProjects} from './run-browser-projects';

const browsers = ['chromium', 'firefox', 'webkit'];
const runLauncher = async (
	args: string[],
	failure: string | null,
	spawnFailure: string | null,
) => {
	const commands: string[][] = [];
	using errors = spyOn(console, 'error').mockImplementation(() => {});
	const exitCode = await runBrowserProjects(args, (command) => {
		commands.push(command);
		const project = command[command.indexOf('--project') + 1];
		if (project === spawnFailure)
			throw new Error('Test process could not spawn');
		return Promise.resolve(project === failure ? 7 : 0);
	});
	return {exitCode, commands, error: errors.mock.calls.flat().join(' ')};
};

test.each([
	{args: [], expected: browsers},
	{args: ['--project', 'chromium'], expected: ['chromium']},
	{args: ['--project=firefox'], expected: ['firefox']},
	{args: ['-p', 'webkit'], expected: ['webkit']},
	{args: ['-pfirefox'], expected: ['firefox']},
	{args: ['-p=webkit'], expected: ['webkit']},
	{
		args: ['-p', 'chromium', '--project=firefox'],
		expected: ['chromium', 'firefox'],
	},
	{
		args: ['--project', 'chromium', '--project', 'webkit'],
		expected: ['chromium', 'webkit'],
	},
	{args: ['--project=*fox'], expected: ['firefox']},
	{args: ['--project=!webkit'], expected: ['chromium', 'firefox']},
	{args: ['--project=*', '--project=!chrom*'], expected: ['firefox', 'webkit']},
	{args: ['--project=*', '-p', '!web*'], expected: ['chromium', 'firefox']},
	{args: ['--project=FIREFOX'], expected: ['firefox']},
	{args: ['--project=chromium', '--project=!chromium'], expected: []},
	{args: ['--project=unknown'], expected: []},
	{args: ['--', '-p', 'webkit'], expected: browsers},
])('preserves project filtering for $args', async ({args, expected}) => {
	const result = await runLauncher(['--reporter=verbose', ...args], null, null);
	expect(result.exitCode, result.error).toBe(expected.length ? 0 : 1);
	expect(
		result.commands.map((command) => command[command.indexOf('--project') + 1]),
	).toEqual(expected);
	for (const command of result.commands) {
		expect(command.slice(0, 2)).toEqual(['bunx', 'vitest']);
		const parsed = parseCLI(command.slice(1)).options;
		const ownProject = command[command.indexOf('--project') + 1];
		expect(parsed.reporter).toEqual(['verbose']);
		// Interpret the documented filters with a separate glob implementation.
		// This checks effective selection rather than requiring a flag layout.
		const allowed = new Set(browsers);
		const included = new Set<string>();
		let hasPositive = false;
		for (const pattern of parsed.project ?? []) {
			const negative = pattern.startsWith('!');
			if (!negative) hasPositive = true;
			const glob = new Bun.Glob(
				(negative ? pattern.slice(1) : pattern).toLowerCase(),
			);
			for (const browser of browsers) {
				if (!glob.match(browser)) continue;
				if (negative) allowed.delete(browser);
				else included.add(browser);
			}
		}

		expect(
			[...allowed].filter((browser) => !hasPositive || included.has(browser)),
		).toEqual([ownProject]);
	}
});

test.each(browsers)('keeps running after %s fails', async (browser) => {
	const result = await runLauncher([], browser, null);
	expect(result.exitCode).toBe(1);
	expect(result.commands).toHaveLength(3);
});

test('keeps running after a browser cannot spawn', async () => {
	const result = await runLauncher([], null, 'chromium');
	expect(result.exitCode).toBe(1);
	expect(result.commands).toHaveLength(3);
});
