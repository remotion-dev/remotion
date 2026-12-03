import type {CommandLineOptions} from './parsed-cli';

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

export const isIgnoredPreviewFlagValue = (
	command: string,
	flag: string,
	value: string,
) => {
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

export const commandFlags = {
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
} as const satisfies Record<string, readonly (keyof CommandLineOptions)[]>;

export type CommandLineFor<
	Command extends keyof typeof commandFlags = keyof typeof commandFlags,
> = Partial<Pick<CommandLineOptions, (typeof commandFlags)[Command][number]>> &
	Pick<CommandLineOptions, 'help' | 'quiet' | 'q'>;
