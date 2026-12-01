import minimist from '../vendor/minimist';
import {Log} from './log';
import {
	BooleanFlags,
	booleanDefaults,
	removedCliFlags,
	type CommandLineOptions,
} from './parsed-cli';

export const renderFlags = [
	'props',
	'height',
	'width',
	'fps',
	'duration',
	'concurrency',
	'pixel-format',
	'image-format',
	'image-sequence-pattern',
	'config',
	'env-file',
	'jpeg-quality',
	'output',
	'overwrite',
	'sequence',
	'codec',
	'audio-codec',
	'audio-bitrate',
	'video-bitrate',
	'buffer-size',
	'max-rate',
	'prores-profile',
	'prores-bits-per-macroblock',
	'x264-preset',
	'gop',
	'crf',
	'browser-executable',
	'chrome-mode',
	'scale',
	'frames',
	'every-nth-frame',
	'muted',
	'enforce-audio-track',
	'disallow-parallel-encoding',
	'disable-shared-memory-capture',
	'number-of-gif-loops',
	'color-space',
	'hardware-acceleration',
	'bundle-cache',
	'log',
	'port',
	'public-dir',
	'public-path',
	'audio-latency-hint',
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
	'repro',
	'binaries-directory',
	'rspack',
	'disable-ask-ai',
	'disable-keyboard-shortcuts',
	'quiet',
	'license-key',
	'public-license-key',
	'is-production',
	'sample-rate',
	'for-seamless-aac-concatenation',
	'separate-audio-to',
	'metadata',
] as const satisfies readonly (keyof CommandLineOptions)[];

export type RenderCommandLine = Partial<
	Pick<CommandLineOptions, (typeof renderFlags)[number]>
> &
	Pick<CommandLineOptions, 'help' | 'quiet' | 'q'>;

export class RenderFlagError extends Error {}

export const parseRenderCommandLine = (
	argv: string[],
): RenderCommandLine & {_: string[]} => {
	const longFlags = new Set<string>([...renderFlags, 'help']);
	const unknownFlags = new Set<string>();

	const commandLine = minimist<RenderCommandLine>(argv, {
		boolean: BooleanFlags,
		default: booleanDefaults,
		onFlag: (flag, argument) => {
			const long = argument.startsWith('--');
			const [argumentName = argument] = argument.split('=', 1);
			const name = /^-[a-z]+$/i.test(argument) ? `-${flag}` : argumentName;
			if (long ? longFlags.has(flag) : /^-q+$/.test(name)) {
				return;
			}

			const removedMessage = removedCliFlags.get(flag);
			if (removedMessage) {
				throw new RenderFlagError(removedMessage);
			}

			if (flag === 'frame') {
				throw new RenderFlagError(
					'--frame flag was passed to the `render` command. This flag only works with the `still` command. Did you mean `--frames`? See reference: https://www.remotion.dev/docs/cli/',
				);
			}

			unknownFlags.add(name);
			return false;
		},
	});

	for (const flag of Object.keys(commandLine)) {
		if (flag !== '_' && flag !== 'q' && !longFlags.has(flag)) {
			Reflect.deleteProperty(commandLine, flag);
		}
	}

	if (unknownFlags.size > 0) {
		const names = [...unknownFlags].join(', ');
		Log.warn(
			{indent: false, logLevel: 'warn'},
			`Ignoring unknown ${unknownFlags.size === 1 ? 'flag' : 'flags'} ${names} for remotion render. Run remotion render --help to see the available flags.`,
		);
	}

	return commandLine;
};
