import type {AnyRemotionOption} from '@remotion/renderer';
import {RenderInternals} from '@remotion/renderer';
import {NoReactInternals} from 'remotion/no-react';
import minimist from '../vendor/minimist';
import {packagesSupportedByAdd} from './add';
import {
	bareGroupFlags,
	commandFlags,
	configAndLogFlags,
	isIgnoredFlagValue,
	type CommandFlagDefinition,
	type CommandLineFor,
} from './command-flags';
import {loadLambdaCliMetadata} from './lambda-command';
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

export type CliCommandMetadata = {
	commandFlags: Readonly<Record<string, readonly string[]>>;
	stringFlags: readonly string[];
	booleanFlags: readonly string[];
	aliases: Readonly<Record<string, string>>;
	getRequiredOperands: (command: string) => number;
	getOption: (
		command: string,
		flag: string,
	) => Pick<AnyRemotionOption<unknown>, 'getValue'> | undefined;
};

const getMetadataForArgv = (
	argv: string[],
): CliCommandMetadata | Error | null => {
	if (argv[0] !== 'lambda') {
		if (!argv[0]?.startsWith('-') || !argv.includes('lambda')) {
			return null;
		}

		// A leading flag can take a value. Stop once Lambda cannot be the command.
		const {
			_: [first],
		} = minimist(argv, {
			boolean: ['help'],
			stopEarly: true,
			onFlag: () => false,
			allowSeparateValue: (_flag, _count, next) => next !== 'lambda',
		});
		if (first !== 'lambda') {
			return null;
		}
	}

	try {
		return loadLambdaCliMetadata(RenderInternals.findRemotionRoot());
	} catch (err) {
		// The word 'lambda' can still be an operand of a local command.
		return err instanceof Error ? err : new Error(String(err));
	}
};

const getCommands = (
	definitions: Readonly<Record<string, CommandFlagDefinition<string>>>,
	metadata: CliCommandMetadata | null,
) => {
	const commandPaths = [
		...cliCommandHelp.map(({path}) => path),
		...Object.keys(definitions).map((name) => name.split(' ')),
	];
	return Object.entries(definitions)
		.map(([name, definition]) => {
			const path = name.split(' ');
			const [declaredFlags, parsing] =
				'flags' in definition
					? [definition.flags, definition]
					: [definition, null];
			const flags = new Set<string>([...declaredFlags, 'help']);
			const subcommands = path.map(
				(_part, depth) =>
					new Set(
						commandPaths
							.filter((parts) =>
								path.slice(0, depth).every((part, i) => parts[i] === part),
							)
							.map((parts) => parts[depth]),
					),
			);
			const shortFlags = new Set<string>();
			const alias: Record<string, string> = {};
			for (const [short, long] of Object.entries(
				metadata?.aliases ?? {q: 'quiet', y: 'yes'},
			)) {
				if (flags.has(long)) {
					shortFlags.add(short);
					flags.add(short);
					alias[short] = long;
				}
			}

			const forwardsToPackageManager = name === 'add' || name === 'upgrade';
			const requiredOperands =
				parsing?.requiredTrailingOperands ??
				metadata?.getRequiredOperands(name);
			const boolean = [
				...BooleanFlags.filter(
					(flag) => (!forwardsToPackageManager && !metadata) || flags.has(flag),
				),
				...[
					'dry-run',
					'installed',
					'yes',
					'y',
					...(metadata?.booleanFlags ?? []),
					...(parsing?.booleanFlags ?? []),
				].filter((flag) => flags.has(flag)),
			];
			const string = [
				...StringFlags,
				...(metadata?.stringFlags ?? commandStrings[path[0]!] ?? []),
				...(parsing?.stringFlags ?? []),
			];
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
				// Preserve required operands before consuming unknown flags’ values.
				(requiredOperands !== undefined &&
					positionalCount >= path.length + requiredOperands) ||
				isIgnoredFlagValue(name, flag, next) ||
				(positionalCount < path.length &&
					next !== path[positionalCount] &&
					!subcommands[positionalCount]?.has(next));
			return {
				name,
				path,
				flags,
				shortFlags,
				alias,
				boolean,
				string,
				normalizeFlag: parsing?.normalizeFlag ?? undefined,
				requiredTrailingOperands: parsing?.requiredTrailingOperands ?? 0,
				allowSeparateValue,
			};
		})
		.sort((a, b) => b.path.length - a.path.length);
};

const coreCommands = getCommands(commandFlags, null);
const bareGroups = new Map(
	getCommands(bareGroupFlags, null).map((command) => [
		command.name,
		{...command, string: [...StringFlags, '_', ...configAndLogFlags]},
	]),
);
const lambdaFallback = getCommands({lambda: configAndLogFlags}, null);

type Commands = ReturnType<typeof getCommands>;

const getCommandAt = (
	argv: string[],
	index: number,
	separator: number,
	commands: Commands,
) => {
	const candidates = commands.filter(({path}) => path[0] === argv[index]);
	const direct = candidates.find(({path}) =>
		path.every((part, i) => part === argv[index + i]),
	);
	if (
		candidates.length === 0 ||
		(separator !== -1 && index > separator) ||
		(direct &&
			!candidates.some(
				({path}) =>
					path.length > direct.path.length &&
					direct.path.every((part, i) => path[i] === part),
			))
	) {
		return direct;
	}

	// A value between command words can itself be a subcommand, as in
	// "elements --display-name use add-library <url>".
	let best = direct;
	let bestScore = -1;
	for (const command of candidates) {
		if (best && command.path.length < best.path.length) {
			continue;
		}

		let score = 0;
		let tail = argv.slice(index + 1, separator === -1 ? undefined : separator);
		let literal = false;
		const matches = command.path.slice(1).every((part, i) => {
			if (!literal) {
				tail = minimist(tail, {
					boolean: command.boolean,
					normalizeFlag: command.normalizeFlag,
					stopEarly: true,
					onFlag: (flag) => {
						if (command.flags.has(flag)) {
							score++;
						}

						return false;
					},
					allowSeparateValue: (flag, _count, next) =>
						command.allowSeparateValue(flag, i + 1, next),
				})._;
				if (tail.length === 0 && separator !== -1) {
					tail = argv.slice(separator + 1);
					literal = true;
				}
			}

			const [word, ...rest] = tail;
			tail = rest;
			return word === part;
		});
		if (
			matches &&
			(!best || command.path.length > best.path.length || score > bestScore)
		) {
			best = command;
			bestScore = score;
		}
	}

	return best;
};

type LeadingValue = (flag: string, nextIndex: number) => boolean;

const coreCommandNameValueFlags = [
	'license-key',
	'public-license-key',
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
	'captions-to',
	'image-sequence-pattern',
	'element',
	'composition',
	'display-name',
	'root-file',
	'media-dir',
	'version',
	...Object.values(commandFlags).flatMap((definition) =>
		'flags' in definition ? definition.stringFlags : [],
	),
];

const getCommandAfterLeadingFlags = (
	argv: string[],
	separator: number,
	commands: Commands,
	metadata: CliCommandMetadata | null,
) => {
	const commandNameValueFlags = new Set([
		...coreCommandNameValueFlags,
		...(metadata?.stringFlags ?? []),
	]);
	const commandsAt = argv.map((_arg, index) =>
		getCommandAt(argv, index, separator, commands),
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
		command: Commands[number] | undefined,
	) => {
		const tail = minimist(beforeSeparator, {
			boolean: command?.boolean ?? BooleanFlags,
			normalizeFlag: command?.normalizeFlag,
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

	const legacyIndex = commandIndex(null, undefined);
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
			!commandsAt[nextIndex] ||
			(metadata !== null &&
				commandsAt[nextIndex]?.name === 'lambda' &&
				nextIndex < legacyIndex) ||
			declaredFlags.has(flag);
		if (commandIndex(allowLeadingValue, legacyCommand) === legacyIndex) {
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
				(metadata !== null &&
					next.name === 'lambda' &&
					nextIndex < legacyIndex &&
					matchesLegacy) ||
				next.flags.has(flag) ||
				(commandNameValueFlags.has(flag) && command.flags.has(flag))
			);
		}, command);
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

export const parseCommandFlags = <
	T extends Record<string, unknown> = CommandLineFor,
>(
	argv: string[],
	suppliedMetadata: CliCommandMetadata | null = null,
): (T & {_: string[]}) | null => {
	const loaded = suppliedMetadata ?? getMetadataForArgv(argv);
	const metadata = loaded instanceof Error ? null : loaded;
	const commands = [
		...coreCommands,
		...(metadata
			? getCommands(metadata.commandFlags, metadata)
			: lambdaFallback),
	];
	const separator = argv.indexOf('--');
	const leading = argv[0]?.startsWith('-')
		? getCommandAfterLeadingFlags(argv, separator, commands, metadata)
		: null;
	let command = leading?.command ?? getCommandAt(argv, 0, separator, commands);

	if (!command && argv.some((arg) => bareGroups.has(arg))) {
		// A flag value may itself be a group name. Prefer the ordinary positional
		// arguments, then recover a group swallowed by a leading unknown flag.
		for (const protectGroupName of [false, true]) {
			const allowSeparateValue = (flag: string, count: number, next: string) =>
				!protectGroupName ||
				count > 0 ||
				configAndLogFlags.some((accepted) => accepted === flag) ||
				!bareGroups.has(next);
			const {_: positionals} = minimist(argv, {
				boolean: BooleanFlags,
				onFlag: () => false,
				allowSeparateValue,
			});
			if (positionals.length > 0) {
				const group =
					positionals.length === 1 && bareGroups.get(positionals[0]!);
				if (group) {
					command = {...group, allowSeparateValue};
				}

				break;
			}
		}
	}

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
	let hasEnoughTrailingOperands = false;

	const commandLine = minimist<T>(argv, {
		boolean: command.boolean,
		normalizeFlag: command.normalizeFlag,
		string: command.string,
		alias: command.alias,
		default: {
			...booleanDefaults,
			'dry-run': null,
			installed: null,
			yes: null,
			y: null,
		},
		allowSeparateValue: (flag, positionalCount, next, nextIndex) => {
			if (positionalCount === 0 && leading) {
				return nextIndex < leading.index;
			}

			if (command.allowSeparateValue(flag, positionalCount, next)) {
				return true;
			}

			// Consume an unknown flag's value only if the required operands still follow.
			const operandCount = positionalCount - command.path.length;
			if (
				operandCount >= 0 &&
				operandCount < command.requiredTrailingOperands &&
				!next.startsWith('-')
			) {
				const needed = command.requiredTrailingOperands - operandCount;
				hasEnoughTrailingOperands ||=
					minimist(argv.slice(nextIndex + 1), {
						boolean: command.boolean,
						alias: command.alias,
						normalizeFlag: command.normalizeFlag,
						stopEarly: needed === 1,
						onFlag: () => false,
					})._.length >= needed;
				return hasEnoughTrailingOperands;
			}

			return false;
		},
		onFlag: (flag, argument) => {
			const long = argument.startsWith('--');
			const [argumentName = argument] = argument.split('=', 1);
			const name = /^-[a-z]+$/i.test(argument) ? `-${flag}` : argumentName;
			if (
				long ? command.flags.has(flag) : command.shortFlags.has(name.slice(1))
			) {
				return;
			}

			// The optional package provides the flag list. Let dispatch report a missing installation.
			if (!metadata && command.name === 'lambda') {
				return false;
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

	if (
		!commandLine.help &&
		command.name === 'lambda' &&
		loaded instanceof Error
	) {
		throw new CommandFlagError(loaded.message);
	}

	if (!commandLine.help && command.name !== 'help' && errorMessage !== null) {
		throw new CommandFlagError(errorMessage);
	}

	for (const flag of Object.keys(commandLine)) {
		if (flag !== '_' && !command.flags.has(flag)) {
			Reflect.deleteProperty(commandLine, flag);
		} else if (
			metadata?.commandFlags[command.name] &&
			!commandLine.help &&
			commandLine[flag] !== null &&
			commandLine[flag] !== undefined
		) {
			const option = metadata.getOption(command.name, flag);
			if (option) {
				try {
					Reflect.set(commandLine, flag, option.getValue({commandLine}).value);
				} catch (err) {
					throw new CommandFlagError((err as Error).message);
				}
			}
		}
	}

	if (unknownFlags.size > 0) {
		const flags = `${unknownFlags.size === 1 ? 'flag' : 'flags'} ${[...unknownFlags].join(', ')} for remotion ${command.name}.`;
		const help = `Run remotion ${command.name} --help to see the available flags.`;
		if (NoReactInternals.ENABLE_V5_BREAKING_CHANGES) {
			throw new CommandFlagError(`Unknown ${flags} ${help}`);
		}

		Log.warn(
			{indent: false, logLevel: 'warn'},
			`Ignoring unknown ${flags} This will be an error in Remotion 5.0. ${help}`,
		);
	}

	return commandLine;
};
