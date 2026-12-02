import minimist from '../vendor/minimist';
import {
	commandFlags,
	isIgnoredPreviewFlagValue,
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

const commands = Object.entries(commandFlags)
	.map(([name, declaredFlags]) => {
		const path = name.split(' ');
		const flags = new Set<string>([...declaredFlags, 'help', 'q']);
		const allowSeparateValue = (
			flag: string,
			positionalCount: number,
			next: string,
		) =>
			flags.has(flag) ||
			isIgnoredPreviewFlagValue(name, flag, next) ||
			(positionalCount < path.length && next !== path[positionalCount]);
		return {name, path, flags, allowSeparateValue};
	})
	.sort((a, b) => b.path.length - a.path.length);

const getCommandAt = (argv: string[], index: number, separator: number) =>
	commands.find(({path, allowSeparateValue}) => {
		if (path[0] !== argv[index]) {
			return false;
		}

		if (path.every((part, i) => part === argv[index + i])) {
			return true;
		}

		if (separator !== -1 && index > separator) {
			return false;
		}

		const positionals = minimist(argv.slice(index + 1), {
			boolean: BooleanFlags,
			onFlag: () => false,
			allowSeparateValue: (flag, count, next) =>
				allowSeparateValue(flag, count + 1, next),
		})._;
		return path.slice(1).every((part, i) => part === positionals[i]);
	});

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
	const commandIndex = (allowLeadingValue: LeadingValue | null) => {
		const tail = minimist(beforeSeparator, {
			boolean: BooleanFlags,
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
		if (commandIndex(allowLeadingValue) === legacyIndex) {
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
		});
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
	const command = leading?.command ?? getCommandAt(argv, 0, separator);

	if (!command) {
		return null;
	}

	const unknownFlags = new Set<string>();
	let errorMessage: string | null = null;

	const commandLine = minimist<CommandLineFor>(argv, {
		boolean: BooleanFlags,
		string: StringFlags,
		default: booleanDefaults,
		allowSeparateValue: (flag, positionalCount, next, nextIndex) =>
			positionalCount === 0 && leading
				? nextIndex < leading.index
				: command.allowSeparateValue(flag, positionalCount, next),
		onFlag: (flag, argument) => {
			const long = argument.startsWith('--');
			const [argumentName = argument] = argument.split('=', 1);
			const name = /^-[a-z]+$/i.test(argument) ? `-${flag}` : argumentName;
			if (long ? command.flags.has(flag) : /^-q+$/.test(name)) {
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

	if (!commandLine.help && errorMessage !== null) {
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
