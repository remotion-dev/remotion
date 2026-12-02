import minimist from '../vendor/minimist';
import {commandFlags, type CommandLineFor} from './command-flags';
import {Log} from './log';
import {BooleanFlags, booleanDefaults, removedCliFlags} from './parsed-cli';
import {cliCommandHelp, getCliHelpValueFlags} from './print-help';

export class CommandFlagError extends Error {}

const isScopedCommand = (
	name: string | undefined,
): name is keyof typeof commandFlags =>
	name !== undefined &&
	Object.prototype.hasOwnProperty.call(commandFlags, name);

type LeadingValue = (flag: string, next: string) => boolean;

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

const getCommandAfterLeadingFlags = (argv: string[]) => {
	const candidates = new Set(argv.filter(isScopedCommand));
	if (candidates.size === 0) {
		return null;
	}

	const separator = argv.indexOf('--');
	const beforeSeparator = separator === -1 ? argv : argv.slice(0, separator);
	const commandIndex = (allowLeadingValue: LeadingValue | null) => {
		const tail = minimist(beforeSeparator, {
			boolean: BooleanFlags,
			stopEarly: true,
			onFlag: () => false,
			allowSeparateValue: allowLeadingValue
				? (flag, _positionalCount, next) => allowLeadingValue(flag, next)
				: undefined,
		})._;
		if (tail.length > 0) {
			return beforeSeparator.length - tail.length;
		}

		return separator === -1 ? argv.length : separator + 1;
	};

	const legacyIndex = commandIndex(null);
	const legacyCommand = argv[legacyIndex];
	let legacyLeadingValue: LeadingValue | null = null;
	if (
		legacyCommand !== undefined &&
		cliCommandHelp.some(({path}) => path[0] === legacyCommand)
	) {
		const declaredFlags = isScopedCommand(legacyCommand)
			? new Set<string>(commandFlags[legacyCommand])
			: getCliHelpValueFlags(legacyCommand);
		const allowLeadingValue: LeadingValue = (flag, next) =>
			!isScopedCommand(next) || declaredFlags.has(flag);
		if (commandIndex(allowLeadingValue) === legacyIndex) {
			if (!isScopedCommand(legacyCommand)) {
				return null;
			}

			legacyLeadingValue = allowLeadingValue;
		}
	}

	const matches = [...candidates].flatMap((command) => {
		const flags: readonly string[] = commandFlags[command];
		if (command === legacyCommand && legacyLeadingValue) {
			return [
				{
					command,
					flags,
					index: legacyIndex,
					allowLeadingValue: legacyLeadingValue,
				},
			];
		}

		const allowLeadingValue: LeadingValue = (flag, next) =>
			!isScopedCommand(next) ||
			(commandFlags[next] as readonly string[]).includes(flag) ||
			(commandNameValueFlags.has(flag) && flags.includes(flag));
		const index = commandIndex(allowLeadingValue);
		return argv[index] === command
			? [{command, flags, index, allowLeadingValue}]
			: [];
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
	if (legacyLeadingValue && ambiguousValueOptions.size === 0) {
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
				supported: [...otherFlags].filter((flag) => match.flags.includes(flag))
					.length,
			}))
			.sort((a, b) => b.supported - a.supported || b.index - a.index)[0] ?? null
	);
};

export const parseCommandFlags = (
	argv: string[],
): (CommandLineFor & {_: string[]}) | null => {
	const leading = argv[0]?.startsWith('-')
		? getCommandAfterLeadingFlags(argv)
		: null;
	const command = leading?.command ?? argv[0];

	if (!isScopedCommand(command)) {
		return null;
	}

	const longFlags = new Set<string>([...commandFlags[command], 'help', 'q']);
	const unknownFlags = new Set<string>();
	let errorMessage: string | null = null;

	const commandLine = minimist<CommandLineFor>(argv, {
		boolean: BooleanFlags,
		default: booleanDefaults,
		allowSeparateValue: (flag, positionalCount, next) =>
			positionalCount === 0 && leading
				? leading.allowLeadingValue(flag, next)
				: longFlags.has(flag),
		onFlag: (flag, argument) => {
			const long = argument.startsWith('--');
			const [argumentName = argument] = argument.split('=', 1);
			const name = /^-[a-z]+$/i.test(argument) ? `-${flag}` : argumentName;
			if (long ? longFlags.has(flag) : /^-q+$/.test(name)) {
				return;
			}

			const removedMessage = removedCliFlags.get(flag);
			if (removedMessage) {
				errorMessage ??= removedMessage;
			} else if (command === 'render' && flag === 'frame') {
				errorMessage ??=
					'--frame flag was passed to the `render` command. This flag only works with the `still` command. Did you mean `--frames`? See reference: https://www.remotion.dev/docs/cli/';
			} else if (command === 'still' && flag === 'frames') {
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
		if (flag !== '_' && !longFlags.has(flag)) {
			Reflect.deleteProperty(commandLine, flag);
		}
	}

	if (unknownFlags.size > 0) {
		const names = [...unknownFlags].join(', ');
		Log.warn(
			{indent: false, logLevel: 'warn'},
			`Ignoring unknown ${unknownFlags.size === 1 ? 'flag' : 'flags'} ${names} for remotion ${command}. Run remotion ${command} --help to see the available flags.`,
		);
	}

	return commandLine;
};
