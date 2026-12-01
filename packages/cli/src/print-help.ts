import type {LogLevel} from '@remotion/renderer';
import {BrowserSafeApis} from '@remotion/renderer/client';
import {BROWSER_COMMAND} from './browser';
import {
	type CommandHelpEntry,
	type CommandHelpOption,
	getCommandHelp,
	makeCommandHelpOption,
} from './command-help';
import {ELEMENTS_COMMAND} from './elements';
import {ADD_LIBRARY_COMMAND} from './elements/add-library';
import {USE_COMMAND} from './elements/use';
import {GPU_COMMAND} from './gpu';
import {Log} from './log';
import {renderFlags} from './render-flags';
import {VERSIONS_COMMAND} from './versions';

const packagejson = require('../package.json');

const rendererOptions = Object.values(BrowserSafeApis.options);

const cliOnlyOptions: Record<string, CommandHelpOption> = {
	quiet: {
		flag: '--quiet, -q',
		description: 'Reduce console output.',
	},
};

const options = (
	flags: readonly string[],
	descriptionOverrides: Record<string, string> = {},
	imageFormat: 'video' | 'still' | 'both' | null = null,
): (CommandHelpOption & {optionIds: readonly string[]})[] => {
	return flags.map((flag) => {
		const cliOnlyOption = cliOnlyOptions[flag];
		if (cliOnlyOption) {
			return {...cliOnlyOption, optionIds: []};
		}

		const rendererOption =
			flag === 'image-format'
				? imageFormat === 'video'
					? BrowserSafeApis.options.videoImageFormatOption
					: BrowserSafeApis.options.stillImageFormatOption
				: rendererOptions.find((candidate) => candidate.cliFlag === flag);
		if (!rendererOption) {
			throw new Error(`No CLI help metadata exists for --${flag}`);
		}

		return {
			...makeCommandHelpOption({
				option: rendererOption,
				description: descriptionOverrides[flag],
			}),
			optionIds:
				flag === 'image-format' && imageFormat === 'both'
					? [
							BrowserSafeApis.options.stillImageFormatOption.id,
							BrowserSafeApis.options.videoImageFormatOption.id,
						]
					: [rendererOption.id],
		};
	});
};

const compositionImportOptions = [
	{
		flag: '--composition <id>',
		optionIds: [],
		description: 'New composition ID (default: filename without extension).',
	},
	{
		flag: '--root-file <path>',
		optionIds: [],
		description: 'Root file (default: detected automatically).',
	},
	{
		flag: '--dry-run',
		optionIds: [],
		description:
			'Preview the import without installing packages or writing files.',
	},
	...options(
		['width', 'height', 'fps', 'public-dir', 'package-manager', 'log'],
		{
			width: 'Composition width (default: 1920).',
			height: 'Composition height (default: 1080).',
			fps: 'Composition FPS (default: 60 for Canvas Capture, 30 for OpenTimeline).',
		},
	),
];

const studioOptions = options(
	[
		'props',
		'config',
		'env-file',
		'log',
		'port',
		'public-dir',
		'binaries-directory',
		'disable-git-source',
		'audio-latency-hint',
		'disable-keyboard-shortcuts',
		'preserve-pitch-on-playback',
		'disable-canvas-tabs',
		'show-diagnostics',
		'disable-interactivity',
		'sequence-activity-limit',
		'allow-html-in-canvas',
		'editor',
		'coding-agent',
		'double-click-action',
		'rspack',
		'webpack-poll',
		'no-open',
		'browser',
		'browser-args',
		'browser-executable',
		'bundle-cache',
		'chrome-mode',
		'concurrency',
		'image-format',
		'jpeg-quality',
		'pixel-format',
		'scale',
		'crf',
		'prores-profile',
		'prores-bits-per-macroblock',
		'x264-preset',
		'gop',
		'audio-bitrate',
		'video-bitrate',
		'audio-codec',
		'buffer-size',
		'max-rate',
		'every-nth-frame',
		'muted',
		'enforce-audio-track',
		'number-of-gif-loops',
		'color-space',
		'hardware-acceleration',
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
		'sample-rate',
		'for-seamless-aac-concatenation',
		'beep-on-finish',
		'ipv4',
		'number-of-shared-audio-tags',
		'default-premount-in-seconds',
		'high-contrast',
		'show-premounting',
		'show-layer-frame-numbers',
		'experimental-keep-audio-context-alive',
		'preview-sample-rate',
		'cross-site-isolation',
		'disable-ask-ai',
		'force-new',
		'public-license-key',
	],
	{},
	'both',
);

export const cliCommandHelp = [
	{
		path: ['studio'],
		args: ' <entry-point>?',
		description: 'Start the Remotion Studio.',
		documentation: 'https://www.remotion.dev/docs/cli/studio',
		options: studioOptions,
	},
	{
		path: ['preview'],
		args: ' <entry-point>?',
		description: 'Start the Remotion Studio.',
		documentation: 'https://www.remotion.dev/docs/cli/studio',
		options: studioOptions,
		listed: false,
	},
	{
		path: ['render'],
		args: ' [<entry-point|serve-url>] [<composition-id>] [<output-location>]',
		description: 'Render video, audio or an image sequence.',
		documentation: 'https://www.remotion.dev/docs/cli/render',
		options: options(
			renderFlags,
			{
				'image-format': 'Video Image Format',
				'license-key': 'Private license key or "free-license".',
				'public-license-key':
					'Public license key or "free-license". Overrides Config.setPublicLicenseKey().',
				'is-production':
					'Report this render as production. Defaults to false (development).',
			},
			'video',
		),
	},
	{
		path: ['still'],
		args: ' <serve-url|entry-point>? [<composition-id>] [<output-location>]',
		description: 'Render a still frame and save it as an image.',
		documentation: 'https://www.remotion.dev/docs/cli/still',
		options: options(
			[
				'props',
				'height',
				'width',
				'fps',
				'duration',
				'image-format',
				'config',
				'env-file',
				'jpeg-quality',
				'output',
				'overwrite',
				'browser-executable',
				'scale',
				'frame',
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
				'chrome-mode',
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
				'license-key',
				'is-production',
			],
			{
				'license-key': 'Deprecated for still renders.',
				'is-production': 'Deprecated for still renders.',
			},
			'still',
		),
	},
	{
		path: ['compositions'],
		args: ' <serve-url|entry-file>?',
		description: 'Print the available compositions.',
		documentation: 'https://www.remotion.dev/docs/cli/compositions',
		options: options([
			'props',
			'browser-executable',
			'config',
			'env-file',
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
			'enable-multiprocess-on-linux',
			'user-agent',
			'media-cache-size-in-bytes',
			'preferred-effect-backend',
			'offthreadvideo-cache-size-in-bytes',
			'offthreadvideo-video-threads',
			'binaries-directory',
			'chrome-mode',
			'quiet',
			'rspack',
			'disable-ask-ai',
			'disable-keyboard-shortcuts',
		]),
	},
	{
		path: ['lambda'],
		args: ' <command>',
		description: 'Control Remotion Lambda.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli',
		options: [],
	},
	{
		path: ['bundle'],
		args: ' <serve-url|entry-file>?',
		description: 'Create a Remotion bundle to be deployed to the web.',
		documentation: 'https://www.remotion.dev/docs/cli/bundle',
		options: options([
			'config',
			'log',
			'public-dir',
			'out-dir',
			'public-path',
			'disable-git-source',
			'bundle-cache',
			'audio-latency-hint',
			'rspack',
			'disable-ask-ai',
			'disable-keyboard-shortcuts',
			'quiet',
		]),
	},
	{
		path: [BROWSER_COMMAND],
		args: ' <command>',
		description: 'Ensure Remotion has a browser it can use for rendering.',
		documentation: 'https://www.remotion.dev/docs/cli/browser',
		options: [],
	},
	{
		path: [BROWSER_COMMAND, 'ensure'],
		args: '',
		description: 'Ensure Remotion has a browser it can use for rendering.',
		documentation: 'https://www.remotion.dev/docs/cli/browser/ensure',
		options: options(['browser-executable', 'log', 'quiet']),
	},
	{
		path: ['cloudrun'],
		args: ' <command>',
		description: 'Control Remotion Cloud Run.',
		documentation: 'https://www.remotion.dev/docs/cloudrun/cli',
		options: [],
	},
	{
		path: ['benchmark'],
		args: ' [<entry-point>] [composition-ids]',
		description: 'Benchmark rendering one or more compositions.',
		documentation: 'https://www.remotion.dev/docs/cli/benchmark',
		options: options(
			[
				'runs',
				'concurrencies',
				'concurrency',
				'codec',
				'crf',
				'frames',
				'height',
				'width',
				'fps',
				'duration',
				'image-format',
				'pixel-format',
				'props',
				'prores-profile',
				'prores-bits-per-macroblock',
				'x264-preset',
				'gop',
				'jpeg-quality',
				'log',
				'ignore-certificate-errors',
				'chromium-flags',
				'chromium-features',
				'chromium-blink-features',
				'disable-web-security',
				'dark-mode',
				'disable-headless',
				'enable-multiprocess-on-linux',
				'gl',
				'chrome-mode',
				'timeout',
				'scale',
				'port',
				'number-of-gif-loops',
				'every-nth-frame',
				'muted',
				'enforce-audio-track',
				'disallow-parallel-encoding',
				'disable-shared-memory-capture',
				'browser-executable',
				'user-agent',
				'public-dir',
				'public-path',
				'config',
				'env-file',
				'bundle-cache',
				'video-bitrate',
				'audio-bitrate',
				'buffer-size',
				'max-rate',
				'color-space',
				'hardware-acceleration',
				'offthreadvideo-cache-size-in-bytes',
				'offthreadvideo-video-threads',
				'media-cache-size-in-bytes',
				'preferred-effect-backend',
				'binaries-directory',
				'rspack',
				'overwrite',
				'metadata',
				'sample-rate',
				'for-seamless-aac-concatenation',
				'disable-ask-ai',
				'disable-keyboard-shortcuts',
				'quiet',
			],
			{'image-format': 'Video Image Format'},
			'video',
		),
	},
	{
		path: ['skills'],
		args: ' <add | update>',
		description: 'Install or update skills from remotion-dev/skills.',
		documentation: 'https://www.remotion.dev/docs/cli/skills',
		options: [],
	},
	{
		path: ['skills', 'add'],
		args: ' [options]',
		description: 'Install skills from remotion-dev/skills.',
		documentation: 'https://www.remotion.dev/docs/cli/skills',
		options: [],
	},
	{
		path: ['skills', 'update'],
		args: ' [options]',
		description: 'Update skills from remotion-dev/skills.',
		documentation: 'https://www.remotion.dev/docs/cli/skills',
		options: [],
	},
	{
		path: [VERSIONS_COMMAND],
		args: '',
		description: 'Print and validate versions of all Remotion packages.',
		documentation: 'https://www.remotion.dev/docs/cli/versions',
		options: options(['log']),
	},
	{
		path: ['upgrade'],
		args: '',
		description: 'Ensure Remotion is on the newest version.',
		documentation: 'https://www.remotion.dev/docs/cli/upgrade',
		options: options(['package-manager', 'version', 'skip-skills', 'log']),
	},
	{
		path: ['add'],
		args: ' <package-name...>',
		description: 'Add Remotion packages with the correct version.',
		documentation: 'https://www.remotion.dev/docs/cli/add',
		options: options(['package-manager', 'log']),
	},
	{
		path: [ELEMENTS_COMMAND],
		args: ' <command>',
		description: 'Add Element Libraries and install their Elements.',
		documentation: 'https://www.remotion.dev/docs/cli/elements',
		options: [],
	},
	{
		path: [ELEMENTS_COMMAND, USE_COMMAND],
		args: ' <url>',
		description: 'Install an Element from an Element Library page.',
		documentation: 'https://www.remotion.dev/docs/cli/elements/use',
		options: [
			{
				flag: '--element <slug>',
				optionIds: [],
				description: 'Element to install if the page contains several.',
			},
			{
				flag: '--composition <id>',
				optionIds: [],
				description: 'Composition to add the Element to.',
			},
			{
				flag: '--overwrite',
				optionIds: [],
				description:
					'Replace an existing Element file with different contents.',
			},
			{
				flag: '--yes, -y',
				description: 'Install without asking for confirmation.',
				optionIds: [],
			},
			{
				flag: '--dry-run',
				optionIds: [],
				description: 'Preview the installation without changing files.',
			},
			...options(['public-dir', 'package-manager', 'log']),
		],
	},
	{
		path: [ELEMENTS_COMMAND, ADD_LIBRARY_COMMAND],
		args: ' <url>',
		description: 'Add an Element Library to the Remotion config file.',
		documentation: 'https://www.remotion.dev/docs/cli/elements/add-library',
		options: [
			{
				flag: '--display-name <name>',
				optionIds: [],
				description: 'Name of the library in Studio.',
			},
			...options(['config', 'log']),
		],
	},
	{
		path: ['canvas-capture'],
		args: ' <command>',
		description: 'Import Canvas Capture recordings.',
		documentation: 'https://www.remotion.dev/docs/cli/canvas-capture',
		options: [],
	},
	{
		path: ['canvas-capture', 'import'],
		args: ' <file>',
		description:
			'Import a Canvas Capture recording as an editable composition.',
		documentation: 'https://www.remotion.dev/docs/cli/canvas-capture/import',
		options: compositionImportOptions,
	},
	{
		path: ['open-timeline'],
		args: ' <command>',
		description: 'Import OpenTimelineIO timelines.',
		documentation: 'https://www.remotion.dev/docs/cli/open-timeline',
		options: [],
	},
	{
		path: ['open-timeline', 'import'],
		args: ' <file>',
		description: 'Import an OpenTimelineIO file as an editable composition.',
		documentation: 'https://www.remotion.dev/docs/cli/open-timeline/import',
		options: [
			...compositionImportOptions,
			...options(['media-dir', 'binaries-directory']),
		],
	},
	{
		path: ['whisper'],
		args: ' <command>',
		description: 'Transcribe media and manage local Whisper models.',
		documentation: 'https://www.remotion.dev/docs/cli/whisper',
		options: [],
	},
	{
		path: ['whisper', 'transcribe'],
		args: ' <media-file>',
		description: 'Transcribe an audio or video file using Whisper.',
		documentation: 'https://www.remotion.dev/docs/cli/whisper/transcribe',
		options: [
			{
				flag: '--output <path>',
				optionIds: [],
				description:
					'JSON output path. Use - for stdout. Defaults to <media-name>-captions.json or <media-name>-transcript.json with --raw.',
			},
			{
				flag: '--raw',
				optionIds: [],
				description:
					'Write the Whisper result with text, word timestamps, and model.',
			},
			{
				flag: '--model <name>',
				optionIds: [],
				description:
					'Whisper model (default: small.en, or small with --language).',
			},
			{
				flag: '--language <language>',
				optionIds: [],
				description:
					'Spoken language name or code. Required for multilingual models.',
			},
			...options(['overwrite', 'binaries-directory', 'log', 'quiet'], {
				overwrite: 'Overwrite existing output files (default: true).',
			}),
		],
	},
	{
		path: ['whisper', 'install'],
		args: ' <model>',
		description: 'Download a Whisper model to the local cache.',
		documentation: 'https://www.remotion.dev/docs/cli/whisper/install',
		options: options(['log', 'quiet']),
	},
	{
		path: ['whisper', 'rm'],
		args: ' <model>',
		description: 'Remove a Whisper model from the local cache.',
		documentation: 'https://www.remotion.dev/docs/cli/whisper/rm',
		options: options(['log']),
	},
	{
		path: ['whisper', 'rmall'],
		args: '',
		description: 'Remove all Whisper models from the local cache.',
		documentation: 'https://www.remotion.dev/docs/cli/whisper/rmall',
		options: [
			{
				flag: '--yes, -y',
				optionIds: [],
				description: 'Remove all models without asking for confirmation.',
			},
			...options(['log']),
		],
	},
	{
		path: ['whisper', 'ls'],
		args: '',
		description: 'List available Whisper models and their local cache status.',
		documentation: 'https://www.remotion.dev/docs/cli/whisper/ls',
		options: [
			{
				flag: '--installed',
				optionIds: [],
				description: 'Show only installed models.',
			},
			...options(['log']),
		],
	},
	{
		path: [GPU_COMMAND],
		args: '',
		description: 'Print information about how Chrome uses the GPU.',
		documentation: 'https://www.remotion.dev/docs/cli/gpu',
		options: options([
			'log',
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
		]),
	},
	{
		path: ['ffmpeg'],
		args: ' <arguments...>',
		description: 'Execute FFmpeg with all arguments forwarded.',
		documentation: 'https://www.remotion.dev/docs/cli/ffmpeg',
		options: [],
	},
	{
		path: ['ffprobe'],
		args: ' <arguments...>',
		description: 'Execute FFprobe with all arguments forwarded.',
		documentation: 'https://www.remotion.dev/docs/cli/ffprobe',
		options: [],
	},
	{
		path: ['help'],
		args: ' <command...>',
		description: 'Print available commands and flags for the Remotion CLI.',
		documentation: 'https://www.remotion.dev/docs/cli/help',
		options: [],
	},
] satisfies readonly CommandHelpEntry[];

export const printHelp = (
	logLevel: LogLevel,
	selectedPath: readonly string[],
) => {
	if (selectedPath.length === 0) {
		Log.info({indent: false, logLevel}, `@remotion/cli ${packagejson.version}`);
		Log.info(
			{indent: false, logLevel},
			`© ${new Date().getFullYear()} Remotion AG`,
		);
	}

	const lines = getCommandHelp({
		binaryName: 'remotion',
		commands: cliCommandHelp,
		selectedPath,
		rootDocumentation: 'https://www.remotion.dev/docs/cli',
	});
	for (const line of selectedPath.length === 0 ? lines : lines.slice(1)) {
		Log.info({indent: false, logLevel}, line);
	}
};
