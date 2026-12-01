import minimist from '../vendor/minimist';
import {commandFlags, type CommandLineFor} from './command-flags';
import {Log} from './log';
import {BooleanFlags, booleanDefaults, removedCliFlags} from './parsed-cli';
import {cliCommandHelp, getCliHelpValueFlags} from './print-help';

export class CommandFlagError extends Error {}

const isScopedCommand = (
	name: string | undefined,
): name is keyof typeof commandFlags =>
	name === 'render' || name === 'still' || name === 'benchmark';

const positionalsFromCommand = (
	argv: string[],
	allowLeadingValue: ((flag: string, next: string) => boolean) | null,
) =>
	minimist(argv, {
		boolean: BooleanFlags,
		stopEarly: true,
		onFlag: () => false,
		allowSeparateValue: allowLeadingValue
			? (flag, _positionalCount, next) => allowLeadingValue(flag, next)
			: undefined,
	})._;

export const parseCommandFlags = (
	argv: string[],
): (CommandLineFor & {_: string[]}) | null => {
	let command = argv[0];
	let declaredValueFlags: ReadonlySet<string> | null = null;
	const allowLeadingValue = (flag: string, next: string) =>
		!isScopedCommand(next) ||
		(declaredValueFlags === null
			? (commandFlags[next] as readonly string[]).includes(flag)
			: declaredValueFlags.has(flag));

	if (command?.startsWith('-') && argv.some(isScopedCommand)) {
		const legacyPositionals = positionalsFromCommand(argv, null);
		const legacyCommand = legacyPositionals[0];
		if (
			legacyCommand !== undefined &&
			cliCommandHelp.some(({path}) => path[0] === legacyCommand)
		) {
			declaredValueFlags = isScopedCommand(legacyCommand)
				? new Set<string>(commandFlags[legacyCommand])
				: getCliHelpValueFlags(legacyCommand);
			// stopEarly returns the command and its entire tail, even for repeated names.
			if (
				positionalsFromCommand(argv, allowLeadingValue).length !==
				legacyPositionals.length
			) {
				declaredValueFlags = null;
			}
		}

		command =
			declaredValueFlags === null
				? positionalsFromCommand(argv, allowLeadingValue)[0]
				: legacyCommand;
	}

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
			positionalCount === 0
				? allowLeadingValue(flag, next)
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
