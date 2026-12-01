import minimist from '../vendor/minimist';
import {Log} from './log';
import {
	BooleanFlags,
	booleanDefaults,
	removedCliFlags,
	type CommandLineOptions,
} from './parsed-cli';

const sharedFlags = [
	'props',
	'height',
	'width',
	'fps',
	'duration',
	'image-format',
	'config',
	'env-file',
	'jpeg-quality',
	'overwrite',
	'browser-executable',
	'chrome-mode',
	'scale',
	'bundle-cache',
	'log',
	'port',
	'public-dir',
	'public-path',
	'timeout',
	'ignore-certificate-errors',
	'chromium-flags',
	'chromium-features',
	'chromium-blink-features',
	'disable-web-security',
	'disable-headless',
	'dark-mode',
	'gl',
	'user-agent',
	'media-cache-size-in-bytes',
	'preferred-effect-backend',
	'offthreadvideo-cache-size-in-bytes',
	'offthreadvideo-video-threads',
	'enable-multiprocess-on-linux',
	'binaries-directory',
	'rspack',
	'disable-ask-ai',
	'disable-keyboard-shortcuts',
	'quiet',
] as const;

const videoFlags = [
	'concurrency',
	'frames',
	'codec',
	'audio-codec',
	'crf',
	'pixel-format',
	'audio-bitrate',
	'video-bitrate',
	'buffer-size',
	'max-rate',
	'prores-profile',
	'prores-bits-per-macroblock',
	'x264-preset',
	'gop',
	'every-nth-frame',
	'muted',
	'enforce-audio-track',
	'disallow-parallel-encoding',
	'disable-shared-memory-capture',
	'number-of-gif-loops',
	'color-space',
	'hardware-acceleration',
	'sample-rate',
	'for-seamless-aac-concatenation',
	'metadata',
] as const;

export const commandFlags = {
	render: [
		'output',
		'sequence',
		'image-sequence-pattern',
		...videoFlags,
		...sharedFlags,
		'audio-latency-hint',
		'repro',
		'license-key',
		'public-license-key',
		'is-production',
		'separate-audio-to',
	],
	still: [
		'frame',
		'output',
		...sharedFlags,
		'audio-latency-hint',
		'license-key',
		'is-production',
	],
	benchmark: ['runs', 'concurrencies', ...videoFlags, ...sharedFlags],
} as const satisfies Record<string, readonly (keyof CommandLineOptions)[]>;

export type CommandLineFor<
	Command extends keyof typeof commandFlags = keyof typeof commandFlags,
> = Partial<Pick<CommandLineOptions, (typeof commandFlags)[Command][number]>> &
	Pick<CommandLineOptions, 'help' | 'quiet' | 'q'>;

export class CommandFlagError extends Error {}

const isScopedCommand = (
	name: string | undefined,
): name is keyof typeof commandFlags =>
	name === 'render' || name === 'still' || name === 'benchmark';

const flagNamesFor = (command: keyof typeof commandFlags) =>
	new Set<string>([...commandFlags[command], 'help', 'q']);

const allowSeparateValueFor =
	(
		command: keyof typeof commandFlags,
		flags: ReadonlySet<string>,
		preserveLeadingValues: boolean,
	) =>
	(flag: string, positionalCount: number, next: string) =>
		flags.has(flag) ||
		(positionalCount === 0 && (preserveLeadingValues || next !== command));

const firstPositional = (
	argv: string[],
	allowSeparateValue: NonNullable<minimist.Opts['allowSeparateValue']> | null,
) =>
	minimist(argv, {
		boolean: BooleanFlags,
		stopEarly: true,
		onFlag: () => false,
		allowSeparateValue: allowSeparateValue ?? undefined,
	})._[0];

export const parseCommandFlags = (
	argv: string[],
	isKnownCommand: (name: string) => boolean,
): (CommandLineFor & {_: string[]}) | null => {
	let command = argv[0];
	let preserveLeadingValues = false;
	if (command?.startsWith('-')) {
		command = firstPositional(argv, null);
		if (command !== undefined && isKnownCommand(command)) {
			preserveLeadingValues = true;
		} else {
			const candidates = new Set(argv.filter(isScopedCommand));
			command = [...candidates].find((candidate) => {
				const allowValue = allowSeparateValueFor(
					candidate,
					flagNamesFor(candidate),
					false,
				);
				return firstPositional(argv, allowValue) === candidate;
			});
		}
	}

	if (!isScopedCommand(command)) {
		return null;
	}

	const longFlags = flagNamesFor(command);
	const unknownFlags = new Set<string>();
	let errorMessage: string | null = null;

	const commandLine = minimist<CommandLineFor>(argv, {
		boolean: BooleanFlags,
		default: booleanDefaults,
		allowSeparateValue: allowSeparateValueFor(
			command,
			longFlags,
			preserveLeadingValues,
		),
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
