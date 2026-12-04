import {RenderInternals} from '@remotion/renderer';
import {BrowserSafeApis} from '@remotion/renderer/client';
import {StudioServerInternals} from '@remotion/studio-server';
import minimist from '../vendor/minimist';
import {addCommand} from './add';
import {benchmarkCommand} from './benchmark';
import {BROWSER_COMMAND, browserCommand} from './browser';
import {defaultBrowserDownloadProgress} from './browser-download-bar';
import {bundleCommand} from './bundle';
import {chalk} from './chalk';
import {checkForNpmRunFlagPass} from './check-for-npm-run-flag-pass';
import {
	cleanupBeforeQuit,
	handleCtrlC,
	registerCtrlCHandler,
} from './cleanup-before-quit';
import {cloudrunCommand} from './cloudrun-command';
import type {CommandLineFor} from './command-flags';
import {getCommandHelp, makeCommandHelpOption} from './command-help';
import {listCompositionsCommand} from './compositions';
import {determineFinalStillImageFormat} from './determine-image-format';
import {getFileSizeDownloadBar} from './download-progress';
import {ELEMENTS_COMMAND, elementsCommand} from './elements';
import {findEntryPoint} from './entry-point';
import {ffmpegCommand, ffprobeCommand} from './ffmpeg';
import {getCliOptions} from './get-cli-options';
import {getCompositionWithDimensionOverride} from './get-composition-with-dimension-override';
import {loadConfig} from './get-config-file-name';
import {getCrfForCodec} from './get-crf-for-codec';
import {getGitSource} from './get-github-repository';
import {getLicenseKey} from './get-license-key';
import {gpuCommand} from './gpu';
import {supportsHyperlink} from './hyperlinks/is-supported';
import {makeHyperlink} from './hyperlinks/make-link';
import {importCanvasCapture} from './import-canvas-capture';
import {importCompositionCommand} from './import-composition-command';
import {initializeCli} from './initialize-cli';
import {lambdaCommand} from './lambda-command';
import {getLambdaCliOption, lambdaCommandFlags} from './lambda-command-flags';
import {listOfRemotionPackages} from './list-of-remotion-packages';
import {Log} from './log';
import {makeProgressBar} from './make-progress-bar';
import {CommandFlagError, parseCommandFlags} from './parse-command-flags';
import {
	BooleanFlags,
	getParsedCli,
	quietFlagProvided,
	type CommandLineOptions,
} from './parsed-cli';
import {printCompositions} from './print-compositions';
import {printError} from './print-error';
import {printHelp} from './print-help';
import {
	LABEL_WIDTH,
	createOverwriteableCliOutput,
	printFact,
} from './progress-bar';
import {render} from './render';
import {shouldUseNonOverlayingLogger} from './should-use-non-overlaying-logger';
import {skillsCommand} from './skills';
import {still} from './still';
import {studioCommand} from './studio';
import {upgradeCommand} from './upgrade';
import {
	VERSIONS_COMMAND,
	validateVersionsBeforeCommand,
	versionsCommand,
} from './versions';
import {whisperCommand} from './whisper';
import {
	parseWhisperTranscribeCommand,
	transcribeCommand,
} from './whisper/transcribe';

const {packageManagerOption, skipSkillsOption, versionFlagOption} =
	BrowserSafeApis.options;

const runCli = async (
	commandLine: (CommandLineOptions | CommandLineFor) & {_: string[]},
	whisperTranscription: ReturnType<typeof parseWhisperTranscribeCommand>,
): Promise<string | null> => {
	const [command, ...args] = commandLine._;
	const helpPath =
		command === 'help' && (args.length > 0 || !commandLine.help)
			? args
			: commandLine._;
	if (commandLine.help || command === 'help') {
		printHelp('info', helpPath);
		return null;
	}

	const remotionRoot = RenderInternals.findRemotionRoot();
	if (command !== VERSIONS_COMMAND) {
		await validateVersionsBeforeCommand(remotionRoot, 'info');
	}

	const logLevel = await initializeCli(remotionRoot, commandLine);

	const isBun = typeof Bun !== 'undefined';
	if (isBun) {
		const version = Bun.version.split('.');
		if (version.length === 3) {
			if (Number(version[0]) < 1) {
				throw new Error('Please upgrade to at least Bun 1.0.3');
			}

			if (Number(version[1]) === 0 && Number(version[2]) < 3) {
				throw new Error('Please upgrade to at least Bun 1.0.3');
			}
		}
	}

	const isStudio = command === 'studio' || command === 'preview';

	const errorSymbolicationLock = isStudio
		? 0
		: RenderInternals.registerErrorSymbolicationLock();

	handleCtrlC({indent: false, logLevel});
	checkForNpmRunFlagPass({indent: false, logLevel});

	try {
		if (command === 'bundle') {
			await bundleCommand(remotionRoot, args, logLevel, commandLine);
		} else if (command === 'compositions') {
			await listCompositionsCommand(remotionRoot, args, logLevel, commandLine);
		} else if (isStudio) {
			await studioCommand(remotionRoot, args, logLevel, commandLine);
		} else if (command === 'lambda') {
			await lambdaCommand(remotionRoot, args, logLevel, commandLine);
		} else if (command === 'cloudrun') {
			await cloudrunCommand(remotionRoot, args, logLevel);
		} else if (command === 'render') {
			await render(remotionRoot, args, logLevel, commandLine);
		} else if (command === 'still') {
			await still(remotionRoot, args, logLevel, commandLine);
		} else if (command === 'whisper') {
			if (whisperTranscription !== null) {
				return await transcribeCommand({
					remotionRoot,
					commandLine: whisperTranscription,
					logLevel,
				});
			}

			return await whisperCommand({remotionRoot, args, commandLine, logLevel});
		} else if (command === 'ffmpeg') {
			ffmpegCommand(process.argv.slice(3), logLevel);
		} else if (command === 'gpu') {
			await gpuCommand(logLevel, commandLine);
		} else if (command === 'ffprobe') {
			ffprobeCommand(process.argv.slice(3), logLevel);
		} else if (command === 'upgrade') {
			await upgradeCommand({
				remotionRoot,
				packageManager:
					packageManagerOption.getValue({commandLine}).value ?? undefined,
				version: versionFlagOption.getValue({commandLine}).value ?? undefined,
				skipSkills: skipSkillsOption.getValue({commandLine}).value,
				logLevel,
				args,
			});
		} else if (command === 'add') {
			const flagIndex = args.findIndex((arg) => arg.startsWith('-'));
			const packageNames = flagIndex === -1 ? args : args.slice(0, flagIndex);
			if (packageNames.length === 0) {
				throw new Error(
					'Please specify at least one package name. Example: npx remotion add @remotion/transitions',
				);
			}

			await addCommand({
				remotionRoot,
				packageManager:
					packageManagerOption.getValue({commandLine}).value ?? undefined,
				packageNames,
				logLevel,
				args: flagIndex === -1 ? [] : args.slice(flagIndex),
			});
		} else if (command === 'skills') {
			await skillsCommand(args, logLevel, {
				cwd: process.cwd(),
				environment: process.env,
			});
		} else if (command === 'canvas-capture' || command === 'open-timeline') {
			await importCompositionCommand({
				feature: command,
				args,
				remotionRoot,
				commandLine,
				logLevel,
			});
		} else if (command === VERSIONS_COMMAND) {
			await versionsCommand(remotionRoot, logLevel);
		} else if (command === BROWSER_COMMAND) {
			await browserCommand(args, logLevel, commandLine);
		} else if (command === ELEMENTS_COMMAND) {
			await elementsCommand({
				remotionRoot,
				args,
				commandLine,
				logLevel,
			});
		} else if (command === 'benchmark') {
			await benchmarkCommand(remotionRoot, args, logLevel, commandLine);
		} else {
			if (command) {
				Log.error({indent: false, logLevel}, `Command ${command} not found.`);
			}

			printHelp(logLevel, []);
			process.exit(1);
		}
	} catch (err) {
		Log.info({indent: false, logLevel});
		await printError(err as Error, logLevel);
		cleanupBeforeQuit({indent: false, logLevel});
		process.exit(1);
	} finally {
		RenderInternals.unlockErrorSymbolicationLock(errorSymbolicationLock);
		cleanupBeforeQuit({indent: false, logLevel});
	}

	return null;
};

export const cli = async () => {
	const argv = process.argv.slice(2);
	const whisperTranscription = parseWhisperTranscribeCommand(argv);
	let commandLine;
	try {
		commandLine =
			whisperTranscription ?? parseCommandFlags(argv) ?? getParsedCli();
	} catch (err) {
		if (!(err instanceof CommandFlagError)) {
			throw err;
		}

		Log.error({indent: false, logLevel: 'error'}, err.message);
		process.exit(1);
	}

	const outputToStdout =
		!commandLine.help && whisperTranscription?.output === '-';
	const {stdout, stderr} = process;
	const {write} = stdout;
	if (outputToStdout) {
		// Config files and external loggers can write directly to stdout.
		stdout.write = stderr.write.bind(stderr);
	}

	let result: string | null;
	try {
		result = await runCli(commandLine, whisperTranscription);
	} finally {
		if (outputToStdout) {
			stdout.write = write;
		}
	}

	if (result !== null) {
		await new Promise<void>((resolve, reject) => {
			stdout.once('error', reject);
			stdout.write(result, (error) => {
				if (error) {
					reject(error);
					return;
				}

				stdout.removeListener('error', reject);
				resolve();
			});
		});
	}
};

export type {CommandLineOptions as _InternalCommandLineOptions};

export const CliInternals = {
	lambdaCommandFlags,
	getLambdaCliOption,
	parseCommandFlags,
	importCanvasCapture,
	createOverwriteableCliOutput,
	chalk,
	makeProgressBar,
	Log,
	getCliOptions,
	getLicenseKey,
	loadConfig,
	formatBytes: StudioServerInternals.formatBytes,
	initializeCli,
	BooleanFlags,
	quietFlagProvided,
	get parsedCli() {
		return getParsedCli();
	},
	printError,
	getFileSizeDownloadBar,
	determineFinalStillImageFormat,
	minimist,
	findEntryPoint,
	printCompositions,
	listOfRemotionPackages,
	shouldUseNonOverlayingLogger,
	getCompositionWithDimensionOverride,
	defaultBrowserDownloadProgress,
	LABEL_WIDTH,
	printFact,
	makeHyperlink,
	supportsHyperlink,
	getGitSource,
	getCommandHelp,
	makeCommandHelpOption,
	handleCtrlC,
	registerCtrlCHandler,
	getCrfForCodec,
};
