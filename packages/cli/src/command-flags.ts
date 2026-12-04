import type minimist from '../vendor/minimist';
import type {CommandLineOptions} from './parsed-cli';

export type CommandFlagDefinition<Flag extends string> =
	| readonly Flag[]
	| {
			flags: readonly Flag[];
			stringFlags: readonly Flag[];
			booleanFlags: readonly Flag[];
			requiredTrailingOperands: number | null;
			normalizeFlag: NonNullable<minimist.Opts['normalizeFlag']> | null;
	  };

const browserFlags = [
	'browser-executable',
	'chrome-mode',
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
] as const;

const bundlingFlags = [
	'config',
	'log',
	'public-dir',
	'bundle-cache',
	'rspack',
	'quiet',
] as const;

const studioToggleFlags = [
	'disable-ask-ai',
	'disable-keyboard-shortcuts',
] as const;

const studioPreviewFlags = [
	'audio-latency-hint',
	...studioToggleFlags,
] as const;

export const isIgnoredFlagValue = (
	command: string,
	flag: string,
	value: string,
) => {
	if (
		command === 'canvas-capture import' ||
		command === 'open-timeline import'
	) {
		return (
			(flag === 'yes' || flag === 'y') &&
			(value === 'true' || value === 'false')
		);
	}

	if (!['render', 'still', 'compositions', 'benchmark'].includes(command)) {
		return false;
	}

	if (flag === 'audio-latency-hint') {
		return (
			command !== 'benchmark' &&
			['interactive', 'balanced', 'playback'].includes(value)
		);
	}

	return (
		studioToggleFlags.some((toggle) => flag === toggle) &&
		(value === 'true' || value === 'false')
	);
};

const compositionsFlags = [
	'props',
	'env-file',
	'port',
	'public-path',
	'binaries-directory',
	...browserFlags,
	...bundlingFlags,
] as const;

const sharedFlags = [
	...compositionsFlags,
	'height',
	'width',
	'fps',
	'duration',
	'image-format',
	'jpeg-quality',
	'overwrite',
	'scale',
] as const;

const videoEncodingFlags = [
	'concurrency',
	'audio-codec',
	'crf',
	'pixel-format',
	'audio-bitrate',
	'video-bitrate',
	'buffer-size',
	'max-rate',
	'prores-profile',
	'x264-preset',
	'gop',
	'every-nth-frame',
	'muted',
	'enforce-audio-track',
	'disable-shared-memory-capture',
	'number-of-gif-loops',
	'color-space',
	'hardware-acceleration',
	'sample-rate',
	'for-seamless-aac-concatenation',
] as const;

const videoFlags = [
	...videoEncodingFlags,
	'frames',
	'codec',
	'prores-bits-per-macroblock',
	'disallow-parallel-encoding',
	'metadata',
] as const;

const renderDefaultFlags = [
	...browserFlags,
	...videoEncodingFlags,
	'allow-html-in-canvas',
	'image-format',
	'jpeg-quality',
	'scale',
	'beep-on-finish',
	'repro',
	'public-license-key',
] as const;

const studioFlags = [
	'props',
	'env-file',
	'port',
	'binaries-directory',
	'no-open',
	'browser',
	'browser-args',
	'force-new',
	'ipv4',
	'webpack-poll',
	'cross-site-isolation',
	'editor',
	'coding-agent',
	'double-click-action',
	'disable-canvas-tabs',
	'disable-interactivity',
	'preserve-pitch-on-playback',
	'sequence-activity-limit',
	'number-of-shared-audio-tags',
	'default-premount-in-seconds',
	'high-contrast',
	'show-premounting',
	'show-layer-frame-numbers',
	'show-diagnostics',
	'experimental-keep-audio-context-alive',
	'preview-sample-rate',
	'prores-bits-per-macroblock',
	'disable-git-source',
	...studioPreviewFlags,
	'license-key',
	...bundlingFlags,
	...renderDefaultFlags,
] as const;

export const configAndLogFlags = ['config', 'log'] as const;

export const bareGroupFlags = {
	browser: configAndLogFlags,
	'canvas-capture': configAndLogFlags,
	elements: configAndLogFlags,
	'open-timeline': configAndLogFlags,
	skills: configAndLogFlags,
	whisper: configAndLogFlags,
} as const;

const compositionImportFlags = [
	'composition',
	'root-file',
	'dry-run',
	'width',
	'height',
	'fps',
	'public-dir',
	'package-manager',
	...configAndLogFlags,
] as const;

export const commandFlags = {
	help: [],
	add: ['package-manager', ...configAndLogFlags],
	upgrade: ['package-manager', 'version', 'skip-skills', ...configAndLogFlags],
	versions: configAndLogFlags,
	gpu: [
		...configAndLogFlags,
		'gl',
		'chrome-mode',
		'browser-executable',
		'user-agent',
		'disable-web-security',
		'ignore-certificate-errors',
		'chromium-flags',
		'chromium-features',
		'chromium-blink-features',
		'enable-multiprocess-on-linux',
		'timeout',
		'disable-headless',
		'dark-mode',
		'quiet',
	],
	'elements use': [
		'element',
		'composition',
		'overwrite',
		'yes',
		'dry-run',
		'public-dir',
		'package-manager',
		...configAndLogFlags,
	],
	'elements add-library': ['display-name', ...configAndLogFlags],
	'canvas-capture import': compositionImportFlags,
	'open-timeline import': [
		...compositionImportFlags,
		'media-dir',
		'binaries-directory',
	],
	'whisper transcribe': {
		flags: [
			'output',
			'raw',
			'model',
			'language',
			'overwrite',
			'binaries-directory',
			...configAndLogFlags,
			'quiet',
		],
		stringFlags: ['output', 'model', 'language', 'binaries-directory'],
		booleanFlags: ['raw'],
		requiredTrailingOperands: 1,
		normalizeFlag(argument, next) {
			if (argument === '--output' && next === '-') {
				return {argument: '--output=-', consumeNext: true};
			}

			if (
				argument === '--no-overwrite' ||
				argument.startsWith('--no-overwrite=')
			) {
				return {
					argument: `--overwrite=${argument === '--no-overwrite=false'}`,
					consumeNext: false,
				};
			}

			return null;
		},
	},
	'whisper ls': ['installed', ...configAndLogFlags],
	'whisper install': [...configAndLogFlags, 'quiet'],
	'whisper rm': configAndLogFlags,
	'whisper rmall': ['yes', ...configAndLogFlags],
	'whisper help': configAndLogFlags,
	'browser ensure': [
		'browser-executable',
		'chrome-mode',
		'config',
		'log',
		'quiet',
	],
	studio: studioFlags,
	preview: studioFlags,
	compositions: compositionsFlags,
	bundle: [
		'out-dir',
		'public-path',
		'disable-git-source',
		...studioPreviewFlags,
		'license-key',
		...bundlingFlags,
		...renderDefaultFlags,
	],
	render: [
		'output',
		'sequence',
		'image-sequence-pattern',
		...videoFlags,
		...sharedFlags,
		'repro',
		'license-key',
		'public-license-key',
		'is-production',
		'separate-audio-to',
	],
	still: ['frame', 'output', ...sharedFlags, 'license-key', 'is-production'],
	benchmark: [
		'runs',
		'concurrencies',
		'sequence',
		...videoFlags,
		...sharedFlags,
	],
} as const satisfies Record<
	string,
	CommandFlagDefinition<keyof CommandLineOptions>
>;

type FlagList<Definition> = Definition extends {flags: infer Flags}
	? Flags
	: Definition;

export type CommandLineFor<
	Command extends keyof typeof commandFlags = keyof typeof commandFlags,
> = Partial<
	Pick<CommandLineOptions, FlagList<(typeof commandFlags)[Command]>[number]>
> &
	Pick<CommandLineOptions, 'help' | 'quiet' | 'q'>;
