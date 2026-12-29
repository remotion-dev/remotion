import type {LogLevel} from '@remotion/renderer';
import {RenderInternals} from '@remotion/renderer';
import {BrowserSafeApis} from '@remotion/renderer/client';
import {BROWSER_COMMAND} from './browser';
import {bareGroupFlags, commandFlags} from './command-flags';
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
import {VERSIONS_COMMAND} from './versions';

const packagejson = require('../package.json');

const rendererOptions = Object.values(BrowserSafeApis.options);

const flagSyntax: Readonly<Record<string, string>> = {
	'captions-to': '--captions-to <path.json>',
	composition: '--composition <id>',
	'display-name': '--display-name <name>',
	element: '--element <slug>',
	language: '--language <language>',
	model: '--model <name>',
	'root-file': '--root-file <path>',
	'whisper-output': '--output <path>',
	yes: '--yes, -y',
};

const cliOnlyOptions: Record<string, CommandHelpOption> = {
	quiet: {
		flag: '--quiet, -q, --q',
		description: 'Reduce console output.',
	},
};

const options = (
	flags: readonly string[],
	descriptionOverrides: Record<string, string> = {},
	imageFormat: 'video' | 'still' | 'both' | null = null,
	optionOverrides: Readonly<
		Record<string, (typeof rendererOptions)[number]>
	> = {},
): (CommandHelpOption & {optionIds: readonly string[]})[] => {
	return flags.map((flag) => {
		const cliOnlyOption = cliOnlyOptions[flag];
		if (cliOnlyOption) {
			return {...cliOnlyOption, optionIds: []};
		}

		const rendererOption =
			optionOverrides[flag] ??
			(flag === 'image-format'
				? imageFormat === 'video'
					? BrowserSafeApis.options.videoImageFormatOption
					: BrowserSafeApis.options.stillImageFormatOption
				: rendererOptions.find((candidate) => candidate.cliFlag === flag));
		if (!rendererOption) {
			throw new Error(`No CLI help metadata exists for --${flag}`);
		}

		const help = makeCommandHelpOption({
			option: rendererOption,
			description: descriptionOverrides[flag],
		});
		return {
			...help,
			flag: flagSyntax[rendererOption.id] ?? help.flag,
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

const compositionImportDescriptions = {
	composition: 'New composition ID (default: filename without extension).',
	'root-file': 'Root file (default: detected automatically).',
	'dry-run': 'Preview the import without installing packages or writing files.',
	width: 'Composition width (default: 1920).',
	height: 'Composition height (default: 1080).',
	fps: 'Composition FPS (default: 60 for Canvas Capture, 30 for OpenTimeline).',
};

const studioOptions = options(
	commandFlags.studio.filter(
		(flag) => flag !== 'license-key' && flag !== 'disable-canvas-tabs',
	),
	{
		'browser-args': 'Pass arguments to the browser selected with --browser.',
	},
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
			commandFlags.render,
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
			commandFlags.still.filter(
				(flag) => flag !== 'license-key' && flag !== 'is-production',
			),
			{},
			'still',
		),
	},
	{
		path: ['compositions'],
		args: ' <serve-url|entry-file>?',
		description: 'Print the available compositions.',
		documentation: 'https://www.remotion.dev/docs/cli/compositions',
		options: options(commandFlags.compositions),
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
		options: options(
			commandFlags.bundle.filter((flag) => flag !== 'license-key'),
			{},
			'both',
		),
	},
	{
		path: [BROWSER_COMMAND],
		args: ' <command>',
		description: 'Ensure Remotion has a browser it can use for rendering.',
		documentation: 'https://www.remotion.dev/docs/cli/browser',
		options: options(bareGroupFlags.browser),
	},
	{
		path: [BROWSER_COMMAND, 'ensure'],
		args: '',
		description: 'Ensure Remotion has a browser it can use for rendering.',
		documentation: 'https://www.remotion.dev/docs/cli/browser/ensure',
		options: options(commandFlags['browser ensure']),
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
			commandFlags.benchmark.filter((flag) => flag !== 'overwrite'),
			{'image-format': 'Video Image Format'},
			'video',
		),
	},
	{
		path: ['skills'],
		args: ' <add | update>',
		description: 'Install or update skills from remotion-dev/skills.',
		documentation: 'https://www.remotion.dev/docs/cli/skills',
		options: options(bareGroupFlags.skills),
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
		options: options(commandFlags.versions),
	},
	{
		path: ['upgrade'],
		args: ' [-- <package-manager-args...>]',
		description: 'Ensure Remotion is on the newest version.',
		documentation: 'https://www.remotion.dev/docs/cli/upgrade',
		options: options(commandFlags.upgrade),
	},
	{
		path: ['add'],
		args: ' <package-name...> [-- <package-manager-args...>]',
		description: 'Add Remotion packages with the correct version.',
		documentation: 'https://www.remotion.dev/docs/cli/add',
		options: options(commandFlags.add),
	},
	{
		path: [ELEMENTS_COMMAND],
		args: ' <command>',
		description: 'Add Element Libraries and install their Elements.',
		documentation: 'https://www.remotion.dev/docs/cli/elements',
		options: options(bareGroupFlags.elements),
	},
	{
		path: [ELEMENTS_COMMAND, USE_COMMAND],
		args: ' <url>',
		description: 'Install an Element from an Element Library page.',
		documentation: 'https://www.remotion.dev/docs/cli/elements/use',
		options: options(
			commandFlags['elements use'],
			{
				element: 'Element to install if the page contains several.',
				composition: 'Composition to add the Element to.',
				overwrite: 'Replace an existing Element file with different contents.',
				yes: 'Install without asking for confirmation.',
				'dry-run': 'Preview the installation without changing files.',
			},
			null,
			{overwrite: BrowserSafeApis.options.elementOverwriteOption},
		),
	},
	{
		path: [ELEMENTS_COMMAND, ADD_LIBRARY_COMMAND],
		args: ' <url>',
		description: 'Add an Element Library to the Remotion config file.',
		documentation: 'https://www.remotion.dev/docs/cli/elements/add-library',
		options: options(commandFlags['elements add-library'], {
			'display-name': 'Name of the library in Studio.',
		}),
	},
	{
		path: ['canvas-capture'],
		args: ' <command>',
		description: 'Import Canvas Capture recordings.',
		documentation: 'https://www.remotion.dev/docs/cli/canvas-capture',
		options: options(bareGroupFlags['canvas-capture']),
	},
	{
		path: ['canvas-capture', 'import'],
		args: ' <file>',
		description:
			'Import a Canvas Capture recording as an editable composition.',
		documentation: 'https://www.remotion.dev/docs/cli/canvas-capture/import',
		options: options(
			commandFlags['canvas-capture import'],
			compositionImportDescriptions,
		),
	},
	{
		path: ['open-timeline'],
		args: ' <command>',
		description: 'Import OpenTimelineIO timelines.',
		documentation: 'https://www.remotion.dev/docs/cli/open-timeline',
		options: options(bareGroupFlags['open-timeline']),
	},
	{
		path: ['open-timeline', 'import'],
		args: ' <file>',
		description: 'Import an OpenTimelineIO file as an editable composition.',
		documentation: 'https://www.remotion.dev/docs/cli/open-timeline/import',
		options: options(
			commandFlags['open-timeline import'],
			compositionImportDescriptions,
		),
	},
	{
		path: ['whisper'],
		args: ' <command>',
		description: 'Transcribe media and manage local Whisper models.',
		documentation: 'https://www.remotion.dev/docs/cli/whisper',
		options: options(bareGroupFlags.whisper),
	},
	{
		path: ['whisper', 'transcribe'],
		args: ' <media-file>',
		description: 'Transcribe an audio or video file using Whisper.',
		documentation: 'https://www.remotion.dev/docs/cli/whisper/transcribe',
		options: options(
			commandFlags['whisper transcribe'].flags,
			{
				output:
					'JSON output path. Use - for stdout. Defaults to <media-name>-captions.json or <media-name>-transcript.json with --raw.',
				raw: 'Write the Whisper result with text, word timestamps, and model.',
				model: 'Whisper model (default: small.en, or small with --language).',
				language:
					'Spoken language name or code. Required for multilingual models.',
				overwrite:
					'Overwrite existing output files (default: true). Use --no-overwrite or --overwrite=false to keep an existing file.',
			},
			null,
			{output: BrowserSafeApis.options.whisperOutputOption},
		),
	},
	{
		path: ['whisper', 'install'],
		args: ' <model>',
		description: 'Download a Whisper model to the local cache.',
		documentation: 'https://www.remotion.dev/docs/cli/whisper/install',
		options: options(commandFlags['whisper install']),
	},
	{
		path: ['whisper', 'rm'],
		args: ' <model>',
		description: 'Remove a Whisper model from the local cache.',
		documentation: 'https://www.remotion.dev/docs/cli/whisper/rm',
		options: options(commandFlags['whisper rm']),
	},
	{
		path: ['whisper', 'rmall'],
		args: '',
		description: 'Remove all Whisper models from the local cache.',
		documentation: 'https://www.remotion.dev/docs/cli/whisper/rmall',
		options: options(commandFlags['whisper rmall'], {
			yes: 'Remove all models without asking for confirmation.',
		}),
	},
	{
		path: ['whisper', 'ls'],
		args: '',
		description: 'List available Whisper models and their local cache status.',
		documentation: 'https://www.remotion.dev/docs/cli/whisper/ls',
		options: options(commandFlags['whisper ls'], {
			installed: 'Show only installed models.',
		}),
	},
	{
		path: ['whisper', 'help'],
		args: ' [command]',
		description: 'Show help for Whisper commands.',
		documentation: 'https://www.remotion.dev/docs/cli/whisper',
		options: options(commandFlags['whisper help']),
	},
	{
		path: [GPU_COMMAND],
		args: '',
		description: 'Print information about how Chrome uses the GPU.',
		documentation: 'https://www.remotion.dev/docs/cli/gpu',
		options: options(commandFlags.gpu),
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
		options: options(commandFlags.help),
	},
] satisfies readonly CommandHelpEntry[];

const loadCloudCliHelp = (command: 'lambda' | 'cloudrun') => {
	try {
		const path = require.resolve(`@remotion/${command}/internal/help`, {
			paths: [RenderInternals.findRemotionRoot()],
		});
		const help = require(path);
		return {
			commands: (help[`${command}CommandHelp`] ??
				[]) as readonly CommandHelpEntry[],
			printHelp: help.printHelp as (args: string[], logLevel: LogLevel) => void,
		};
	} catch {
		return null;
	}
};

export const getCliHelpValueFlags = (command: string) => {
	const cloud =
		command === 'lambda' || command === 'cloudrun'
			? loadCloudCliHelp(command)
			: null;
	return new Set(
		[...cliCommandHelp, ...(cloud?.commands ?? [])].flatMap((entry) =>
			entry.options.flatMap(({flag}) => {
				const valueFlag = /^--([^ ,]+) </.exec(flag)?.[1];
				return valueFlag ? [valueFlag] : [];
			}),
		),
	);
};

export const printHelp = (
	logLevel: LogLevel,
	selectedPath: readonly string[],
) => {
	const [command, ...args] = selectedPath;
	if (command === 'lambda' || command === 'cloudrun') {
		const cloud = loadCloudCliHelp(command);
		if (typeof cloud?.printHelp === 'function') {
			try {
				cloud.printHelp(args, logLevel);
				return;
			} catch {
				// Fall back to the help available in the CLI.
			}
		}
	}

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
