import minimist from '../vendor/minimist';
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

export const parseRenderCommandLine = (
	argv: string[],
): RenderCommandLine & {_: string[]} => {
	const longFlags = new Set<string>([...renderFlags, 'help']);
	const allowed = (flag: string) => longFlags.has(flag) || flag === 'q';

	return minimist<RenderCommandLine>(argv, {
		boolean: BooleanFlags.filter(allowed),
		default: Object.fromEntries(
			Object.entries(booleanDefaults).filter(([flag]) => allowed(flag)),
		),
		onFlag: (flag, argument) => {
			const long = argument.startsWith('--');
			if (
				long
					? longFlags.has(flag)
					: flag === 'q' && /^-q+(?:=|$)/.test(argument)
			) {
				return;
			}

			const removedMessage = removedCliFlags.get(flag);
			if (removedMessage) {
				throw new Error(removedMessage);
			}

			if (flag === 'frame') {
				throw new Error(
					'--frame flag was passed to the `render` command. This flag only works with the `still` command. Did you mean `--frames`? See reference: https://www.remotion.dev/docs/cli/',
				);
			}

			const name = long ? `--${flag}` : argument.split('=')[0];
			throw new Error(
				`Unknown flag ${name} for remotion render. Run remotion render --help to see the available flags.`,
			);
		},
	});
};
