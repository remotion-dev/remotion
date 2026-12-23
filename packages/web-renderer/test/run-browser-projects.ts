import {parseCLI} from 'vitest/node';

const browsers = ['chromium', 'firefox', 'webkit'];

export const runBrowserProjects = async (
	argv: string[],
	run: (command: string[]) => Promise<number>,
) => {
	let optionsEnded = false;
	const args = argv.map((argument) => {
		if (argument === '--') optionsEnded = true;
		if (optionsEnded) return argument;
		// Keep short and long filters in one array when Vitest parses mixed aliases.
		if (argument === '-p') return '--project';
		if (argument.startsWith('-p=')) return `--project=${argument.slice(3)}`;
		if (argument.startsWith('-p')) return `--project=${argument.slice(2)}`;
		return argument;
	});
	const {options} = parseCLI(['vitest', ...args]);
	const patterns = options.project ?? [];
	const wildcard = (pattern: string) =>
		new RegExp(
			`^${pattern
				.split('*')
				.map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
				.join('.*')}$`,
			'i',
		);
	const included = patterns
		.filter((pattern) => !pattern.startsWith('!'))
		.map(wildcard);
	const excluded = patterns
		.filter((pattern) => pattern.startsWith('!'))
		.map((pattern) => wildcard(pattern.slice(1)));
	const selected = browsers.filter(
		(browser) =>
			!excluded.some((pattern) => pattern.test(browser)) &&
			(included.length === 0 ||
				included.some((pattern) => pattern.test(browser))),
	);
	if (selected.length === 0) {
		// eslint-disable-next-line no-console
		console.error('No browser projects match the requested project filters');
		return 1;
	}

	// Give one browser at a time the whole worker budget on the CI runner.
	let exitCode = 0;
	for (const browser of selected) {
		try {
			const code = await run([
				'bunx',
				'vitest',
				'src/test',
				'--browser',
				'--run',
				'--project',
				browser,
				// Vitest combines positive filters. Exclude the other instances so
				// forwarded filters can never expand this child to another browser.
				...browsers
					.filter((other) => other !== browser)
					.flatMap((other) => ['--project', `!${other}`]),
				...args,
			]);
			if (code !== 0) exitCode = 1;
		} catch (error) {
			// eslint-disable-next-line no-console
			console.error(`Could not run ${browser} browser tests`, error);
			exitCode = 1;
		}
	}

	return exitCode;
};

if (import.meta.main) {
	process.exitCode = await runBrowserProjects(
		process.argv.slice(2),
		(command) =>
			Bun.spawn(command, {
				stdin: 'inherit',
				stdout: 'inherit',
				stderr: 'inherit',
			}).exited,
	);
}
