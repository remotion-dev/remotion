import minimist from '../vendor/minimist';
import {packagesSupportedByAdd} from './add';
import {
	commandFlags,
	isIgnoredFlagValue,
	type CommandLineFor,
} from './command-flags';
import {Log} from './log';
import {
	BooleanFlags,
	booleanDefaults,
	removedCliFlags,
	StringFlags,
} from './parsed-cli';
import {cliCommandHelp, getCliHelpValueFlags} from './print-help';

export class CommandFlagError extends Error {}

const importStrings = [
	'_',
	'config',
	'composition',
	'root-file',
	'public-dir',
	'package-manager',
] as const;
const commandStrings: Readonly<
	Record<string, readonly (keyof CommandLineFor | '_')[]>
> = {
	add: ['_', 'config'],
	upgrade: ['_', 'config', 'version'],
	gpu: ['config', 'browser-executable', 'user-agent'],
	versions: ['config'],
	elements: [
		'_',
		'config',
		'element',
		'composition',
		'display-name',
		'public-dir',
		'package-manager',
	],
	'canvas-capture': importStrings,
	'open-timeline': [...importStrings, 'media-dir', 'binaries-directory'],
	whisper: ['_', 'config', 'log'],
};

const commands = Object.entries(commandFlags)
	.map(([name, declaredFlags]) => {
		const path = name.split(' ');
		const flags = new Set<string>([...declaredFlags, 'help']);
		const subcommands = new Set(
			cliCommandHelp
				.filter((entry) => entry.path[0] === path[0])
				.map((entry) => entry.path[1]),
		);
		const shortFlags = new Set<string>();
		const alias: Record<string, string> = {};
		if (flags.has('quiet')) {
			shortFlags.add('q');
			flags.add('q');
			alias.q = 'quiet';
		}

		if (flags.has('yes')) {
			shortFlags.add('y');
			flags.add('y');
			alias.y = 'yes';
		}

		const forwardsToPackageManager = name === 'add' || name === 'upgrade';
		const boolean = [
			...BooleanFlags.filter(
				(flag) => !forwardsToPackageManager || flags.has(flag),
			),
			...['dry-run', 'installed', 'yes', 'y'].filter((flag) => flags.has(flag)),
		];
		const string = [...StringFlags, ...(commandStrings[path[0]!] ?? [])];
		const allowSeparateValue = (
			flag: string,
			positionalCount: number,
			next: string,
		) =>
			flags.has(flag) ||
			// Drop the value of an unknown package-manager flag, but keep package
			// names that add can install when they follow a flag.
			(forwardsToPackageManager &&
				positionalCount >= path.length &&
				(name === 'upgrade' || !packagesSupportedByAdd.has(next))) ||
			isIgnoredFlagValue(name, flag, next) ||
			(positionalCount < path.length &&
				next !== path[positionalCount] &&
				(positionalCount !== 1 || !subcommands.has(next)));
		return {
			name,
			path,
			flags,
			shortFlags,
			alias,
			boolean,
			string,
			allowSeparateValue,
		};
	})
	.sort((a, b) => b.path.length - a.path.length);

const getCommandAt = (argv: string[], index: number, separator: number) => {
	const candidates = commands.filter(({path}) => path[0] === argv[index]);
	const direct = candidates.find(({path}) =>
		path.every((part, i) => part === argv[index + i]),
	);
	if (
		direct ||
		candidates.length === 0 ||
		(separator !== -1 && index > separator)
	) {
		return direct;
	}

	// A leading option value can itself be a subcommand, as in
	// "elements --display-name use add-library <url>".
	const afterRoot = argv.slice(index + 1);
	let best: (typeof commands)[number] | undefined;
	let bestScore = -1;
	for (const command of candidates) {
		let score = 0;
		const positionals = minimist(afterRoot, {
			boolean: command.boolean,
			stopEarly: true,
			onFlag: (flag) => {
				if (command.flags.has(flag)) {
					score++;
				}

				return false;
			},
			allowSeparateValue: (flag, count, next) =>
				command.allowSeparateValue(flag, count + 1, next),
		})._;
		if (
			score > bestScore &&
			command.path.slice(1).every((part, i) => part === positionals[i])
		) {
			best = command;
			bestScore = score;
		}
	}

	return best;
};

type LeadingValue = (flag: string, nextIndex: number) => boolean;

const commandNameValueFlags: ReadonlySet<string> = new Set([
	'out-dir',
	'config',
	'env-file',
	'props',
	'public-dir',
	'public-path',
	'binaries-directory',
	'browser-executable',
	'browser',
	'browser-args',
	'user-agent',
	'output',
	'separate-audio-to',
	'image-sequence-pattern',
	'element',
	'composition',
	'display-name',
	'root-file',
	'media-dir',
	'version',
] satisfies (keyof CommandLineFor)[]);

const getCommandAfterLeadingFlags = (argv: string[], separator: number) => {
	const commandsAt = argv.map((_arg, index) =>
		getCommandAt(argv, index, separator),
	);
	const candidates = new Set(
		commandsAt.filter((command) => command !== undefined),
	);
	if (candidates.size === 0) {
		return null;
	}

	const beforeSeparator = separator === -1 ? argv : argv.slice(0, separator);
	const commandIndex = (
		allowLeadingValue: LeadingValue | null,
		boolean: string[] = BooleanFlags,
	) => {
		const tail = minimist(beforeSeparator, {
			boolean,
			stopEarly: true,
			onFlag: () => false,
			allowSeparateValue: allowLeadingValue
				? (flag, _count, _next, nextIndex) => allowLeadingValue(flag, nextIndex)
				: undefined,
		})._;
		if (tail.length > 0) {
			return beforeSeparator.length - tail.length;
		}

		return separator === -1 ? argv.length : separator + 1;
	};

	const legacyIndex = commandIndex(null);
	const legacyRoot = argv[legacyIndex];
	const legacyCommand = commandsAt[legacyIndex];
	let matchesLegacy = false;
	if (
		legacyRoot !== undefined &&
		cliCommandHelp.some(({path}) => path[0] === legacyRoot)
	) {
		const declaredFlags =
			legacyCommand?.flags ?? getCliHelpValueFlags(legacyRoot);
		const allowLeadingValue: LeadingValue = (flag, nextIndex) =>
			!commandsAt[nextIndex] || declaredFlags.has(flag);
		if (
			commandIndex(allowLeadingValue, legacyCommand?.boolean) === legacyIndex
		) {
			if (!legacyCommand) {
				return null;
			}

			matchesLegacy = true;
		}
	}

	const matches = [...candidates].flatMap((command) => {
		if (command === legacyCommand && matchesLegacy) {
			return [{command, index: legacyIndex}];
		}

		const index = commandIndex((flag, nextIndex) => {
			const next = commandsAt[nextIndex];
			return (
				!next ||
				next.flags.has(flag) ||
				(commandNameValueFlags.has(flag) && command.flags.has(flag))
			);
		}, command.boolean);
		return commandsAt[index] === command ? [{command, index}] : [];
	});
	if (matches.length < 2) {
		return matches[0] ?? null;
	}

	const ambiguousValueOptions = new Set(
		matches.flatMap(({index}) => {
			const arg = beforeSeparator[index - 1];
			return arg?.startsWith('--') && commandNameValueFlags.has(arg.slice(2))
				? [index - 1]
				: [];
		}),
	);
	if (matchesLegacy && ambiguousValueOptions.size === 0) {
		return matches.find(({index}) => index === legacyIndex) ?? null;
	}

	const otherArgs = beforeSeparator.filter(
		(_arg, index) => !ambiguousValueOptions.has(index),
	);
	const otherFlags = new Set<string>();
	minimist(otherArgs, {
		onFlag: (flag, argument) => {
			if (argument.startsWith('--')) {
				otherFlags.add(flag);
			}

			return false;
		},
		allowSeparateValue: () => false,
	});
	return (
		matches
			.map((match) => ({
				...match,
				supported: [...otherFlags].filter((flag) =>
					match.command.flags.has(flag),
				).length,
			}))
			.sort((a, b) => b.supported - a.supported || b.index - a.index)[0] ?? null
	);
};

export const parseCommandFlags = (
	argv: string[],
): (CommandLineFor & {_: string[]}) | null => {
	const separator = argv.indexOf('--');
	const leading = argv[0]?.startsWith('-')
		? getCommandAfterLeadingFlags(argv, separator)
		: null;
	let command = leading?.command ?? getCommandAt(argv, 0, separator);

	if (!command) {
		if (!argv.some((arg) => arg === '--help' || arg.startsWith('--help='))) {
			return null;
		}

		const root = minimist(argv, {boolean: BooleanFlags});
		if (!root.help || root._.length > 0) {
			return null;
		}

		command = commands.find(({name}) => name === 'help')!;
	}

	const unknownFlags = new Set<string>();
	let errorMessage: string | null = null;

	const commandLine = minimist<CommandLineFor>(argv, {
		boolean: command.boolean,
		string: command.string,
		alias: command.alias,
		default: {
			...booleanDefaults,
			'dry-run': null,
			installed: null,
			yes: null,
			y: null,
		},
		allowSeparateValue: (flag, positionalCount, next, nextIndex) =>
			positionalCount === 0 && leading
				? nextIndex < leading.index
				: command.allowSeparateValue(flag, positionalCount, next),
		onFlag: (flag, argument) => {
			const long = argument.startsWith('--');
			const [argumentName = argument] = argument.split('=', 1);
			const name = /^-[a-z]+$/i.test(argument) ? `-${flag}` : argumentName;
			if (
				long ? command.flags.has(flag) : command.shortFlags.has(name.slice(1))
			) {
				return;
			}

			const removedMessage = removedCliFlags.get(flag);
			if (removedMessage) {
				errorMessage ??= removedMessage;
			} else if (command.name === 'render' && flag === 'frame') {
				errorMessage ??=
					'--frame flag was passed to the `render` command. This flag only works with the `still` command. Did you mean `--frames`? See reference: https://www.remotion.dev/docs/cli/';
			} else if (command.name === 'still' && flag === 'frames') {
				errorMessage ??=
					'--frames flag was passed to the `still` command. This flag works with the `render` and `benchmark` commands. Did you mean `--frame`? See reference: https://www.remotion.dev/docs/cli/';
			} else {
				unknownFlags.add(name);
			}

			return false;
		},
	});

	if (!commandLine.help && command.name !== 'help' && errorMessage !== null) {
		throw new CommandFlagError(errorMessage);
	}

	for (const flag of Object.keys(commandLine)) {
		if (flag !== '_' && !command.flags.has(flag)) {
			Reflect.deleteProperty(commandLine, flag);
		}
	}

	if (unknownFlags.size > 0) {
		const names = [...unknownFlags].join(', ');
		Log.warn(
			{indent: false, logLevel: 'warn'},
			`Ignoring unknown ${unknownFlags.size === 1 ? 'flag' : 'flags'} ${names} for remotion ${command.name}. Run remotion ${command.name} --help to see the available flags.`,
		);
	}

	return commandLine;
};
