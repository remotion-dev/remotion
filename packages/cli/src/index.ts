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
import {cloudrunCommand, tryPrintCloudrunHelp} from './cloudrun-command';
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
import {gpuCommand} from './gpu';
import {supportsHyperlink} from './hyperlinks/is-supported';
import {makeHyperlink} from './hyperlinks/make-link';
import {importCanvasCapture} from './import-canvas-capture';
import {importCompositionCommand} from './import-composition-command';
import {initializeCli} from './initialize-cli';
import {lambdaCommand, tryPrintLambdaHelp} from './lambda-command';
import {listOfRemotionPackages} from './list-of-remotion-packages';
import {Log} from './log';
import {makeProgressBar} from './make-progress-bar';
import {BooleanFlags, parsedCli, quietFlagProvided} from './parsed-cli';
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
	parseWhisperTranscribeArgs,
	transcribeNegatedAliases,
} from './whisper/transcribe';

const {packageManagerOption, skipSkillsOption, versionFlagOption} =
	BrowserSafeApis.options;

const runCli = async (): Promise<string | null> => {
	const [command, ...args] = parsedCli._;
	if (process.argv[2] !== 'ffmpeg' && process.argv[2] !== 'ffprobe') {
		const negatedAliases =
			command === 'whisper' && args[0] === 'transcribe'
				? Object.keys(transcribeNegatedAliases)
				: [];
		const unknownNegation = Object.keys(parsedCli).find(
			(flag) =>
				flag.startsWith('no-') &&
				!BooleanFlags.some((registered) => registered === flag) &&
				!negatedAliases.includes(flag),
		);
		if (unknownNegation) {
			throw new Error(`Unknown flag --${unknownNegation}.`);
		}
	}

	const helpPath =
		command === 'help' && (args.length > 0 || !parsedCli.help)
			? args
			: parsedCli._;
	if (parsedCli.help || command === 'help') {
		const [helpCommand, ...helpArgs] = helpPath;
		if (helpCommand === 'lambda' || helpCommand === 'cloudrun') {
			const helpRemotionRoot = RenderInternals.findRemotionRoot();
			const printed =
				helpCommand === 'lambda'
					? tryPrintLambdaHelp(helpRemotionRoot, helpArgs, 'info')
					: tryPrintCloudrunHelp(helpRemotionRoot, helpArgs, 'info');
			if (printed) {
				return null;
			}
		}

		printHelp('info', helpPath);
		return null;
	}

	const packageManager = packageManagerOption.getValue({
		commandLine: parsedCli,
	}).value;

	const remotionRoot = RenderInternals.findRemotionRoot();
	if (command !== VERSIONS_COMMAND && !parsedCli.help) {
		await validateVersionsBeforeCommand(remotionRoot, 'info');
	}

	const logLevel = await initializeCli(remotionRoot);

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
			await bundleCommand(remotionRoot, args, logLevel);
		} else if (command === 'compositions') {
			await listCompositionsCommand(remotionRoot, args, logLevel);
		} else if (isStudio) {
			await studioCommand(remotionRoot, args, logLevel);
		} else if (command === 'lambda') {
			await lambdaCommand(remotionRoot, args, logLevel);
		} else if (command === 'cloudrun') {
			await cloudrunCommand(remotionRoot, args, logLevel);
		} else if (command === 'render') {
			await render(remotionRoot, args, logLevel);
		} else if (command === 'still') {
			await still(remotionRoot, args, logLevel);
		} else if (command === 'whisper') {
			return await whisperCommand({
				remotionRoot,
				argv: process.argv.slice(3),
				logLevel,
			});
		} else if (command === 'ffmpeg') {
			ffmpegCommand(process.argv.slice(3), logLevel);
		} else if (command === 'gpu') {
			await gpuCommand(logLevel);
		} else if (command === 'ffprobe') {
			ffprobeCommand(process.argv.slice(3), logLevel);
		} else if (command === 'upgrade') {
			await upgradeCommand({
				remotionRoot,
				packageManager: packageManager ?? undefined,
				version:
					versionFlagOption.getValue({commandLine: parsedCli}).value ??
					undefined,
				skipSkills: skipSkillsOption.getValue({commandLine: parsedCli}).value,
				logLevel,
				args,
			});
		} else if (command === 'add') {
			if (args.length === 0) {
				throw new Error(
					'Please specify at least one package name. Example: npx remotion add @remotion/transitions',
				);
			}

			// Find where additional flags start (arguments starting with -)
			const flagIndex = args.findIndex((arg) => arg.startsWith('-'));
			const packageNames = flagIndex === -1 ? args : args.slice(0, flagIndex);
			const additionalArgs = flagIndex === -1 ? [] : args.slice(flagIndex);

			await addCommand({
				remotionRoot,
				packageManager: packageManager ?? undefined,
				packageNames,
				logLevel,
				args: additionalArgs,
			});
		} else if (command === 'skills') {
			await skillsCommand(args, logLevel, {
				cwd: process.cwd(),
				environment: process.env,
			});
		} else if (command === 'canvas-capture' || command === 'open-timeline') {
			await importCompositionCommand({
				feature: command,
				remotionRoot,
				argv: process.argv.slice(2),
				logLevel,
			});
		} else if (command === VERSIONS_COMMAND) {
			await versionsCommand(remotionRoot, logLevel);
		} else if (command === BROWSER_COMMAND) {
			await browserCommand(args, logLevel);
		} else if (command === ELEMENTS_COMMAND) {
			await elementsCommand({
				remotionRoot,
				args,
				argv: process.argv.slice(2),
				logLevel,
			});
		} else if (command === 'benchmark') {
			await benchmarkCommand(remotionRoot, args, logLevel);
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
	const outputToStdout =
		!parsedCli.help &&
		parsedCli._[0] === 'whisper' &&
		process.argv[3] === 'transcribe' &&
		parseWhisperTranscribeArgs(process.argv.slice(4)).output === '-';
	const {stdout, stderr} = process;
	const {write} = stdout;
	if (outputToStdout) {
		// Config files and external loggers can write directly to stdout.
		stdout.write = stderr.write.bind(stderr);
	}

	let result: string | null;
	try {
		result = await runCli();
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

export const CliInternals = {
	importCanvasCapture,
	createOverwriteableCliOutput,
	chalk,
	makeProgressBar,
	Log,
	getCliOptions,
	loadConfig,
	formatBytes: StudioServerInternals.formatBytes,
	initializeCli,
	BooleanFlags,
	quietFlagProvided,
	parsedCli,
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
