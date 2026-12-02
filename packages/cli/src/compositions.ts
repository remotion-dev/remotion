import type {ChromiumOptions, LogLevel} from '@remotion/renderer';
import {RenderInternals} from '@remotion/renderer';
import {BrowserSafeApis} from '@remotion/renderer/client';
import {NoReactInternals} from 'remotion/no-react';
import {defaultBrowserDownloadProgress} from './browser-download-bar';
import {registerCleanupJob} from './cleanup-before-quit';
import type {CommandLineFor} from './command-flags';
import {getRendererPortFromConfigFileAndCliFlag} from './config/preview-server';
import {findEntryPoint} from './entry-point';
import {getEnvironmentVariables} from './get-env';
import {getInputProps} from './get-input-props';
import {getRenderDefaults} from './get-render-defaults';
import {Log} from './log';
import {quietFlagProvided} from './parsed-cli';
import {printCompositions} from './print-compositions';
import {bundleOnCliOrTakeServeUrl} from './setup-cache';

const {
	enableMultiprocessOnLinuxOption,
	offthreadVideoCacheSizeInBytesOption,
	offthreadVideoThreadsOption,
	glOption,
	headlessOption,
	delayRenderTimeoutInMillisecondsOption,
	binariesDirectoryOption,
	publicPathOption,
	publicDirOption,
	chromeModeOption,
	audioLatencyHintOption,
	mediaCacheSizeInBytesOption,
	preferredEffectBackendOption,
	darkModeOption,
	askAIOption,
	keyboardShortcutsOption,
	rspackOption,
	browserExecutableOption,
	userAgentOption,
	disableWebSecurityOption,
	ignoreCertificateErrorsOption,
	bundleCacheOption,
} = BrowserSafeApis.options;

export const listCompositionsCommand = async (
	remotionRoot: string,
	args: string[],
	logLevel: LogLevel,
	commandLine: CommandLineFor<'compositions'>,
) => {
	const {file, reason} = findEntryPoint({
		args,
		remotionRoot,
		logLevel,
		allowDirectory: true,
		firstArgCanBeCompositionId: false,
	});

	if (!file) {
		Log.error(
			{indent: false, logLevel},
			'The `compositions` command requires you to specify a entry point. For example',
		);
		Log.error(
			{indent: false, logLevel},
			'  npx remotion compositions src/index.ts',
		);
		Log.error(
			{indent: false, logLevel},
			'See https://www.remotion.dev/docs/register-root for more information.',
		);
		process.exit(1);
	}

	Log.verbose(
		{indent: false, logLevel},
		'Entry point:',
		file,
		'reason:',
		reason,
	);

	const inputProps = getInputProps(null, logLevel, commandLine);
	const envVariables = getEnvironmentVariables(
		null,
		logLevel,
		false,
		commandLine,
	);
	const quiet = quietFlagProvided(commandLine);

	const browserExecutable = browserExecutableOption.getValue({
		commandLine,
	}).value;
	const userAgent = userAgentOption.getValue({commandLine}).value;
	const disableWebSecurity = disableWebSecurityOption.getValue({
		commandLine,
	}).value;
	const ignoreCertificateErrors = ignoreCertificateErrorsOption.getValue({
		commandLine,
	}).value;
	const publicPath = publicPathOption.getValue({commandLine}).value;
	const timeoutInMilliseconds = delayRenderTimeoutInMillisecondsOption.getValue(
		{
			commandLine,
		},
	).value;
	const binariesDirectory = binariesDirectoryOption.getValue({
		commandLine,
	}).value;
	const darkMode = darkModeOption.getValue({commandLine}).value;
	const offthreadVideoCacheSizeInBytes =
		offthreadVideoCacheSizeInBytesOption.getValue({
			commandLine,
		}).value;
	const offthreadVideoThreads = offthreadVideoThreadsOption.getValue({
		commandLine,
	}).value;
	const publicDir = publicDirOption.getValue({commandLine}).value;
	const chromeMode = chromeModeOption.getValue({
		commandLine,
	}).value;
	const audioLatencyHint = audioLatencyHintOption.getValue({
		commandLine,
	}).value;
	const mediaCacheSizeInBytes = mediaCacheSizeInBytesOption.getValue({
		commandLine,
	}).value;
	const preferredEffectBackend = preferredEffectBackendOption.getValue({
		commandLine,
	}).value;
	const askAIEnabled = askAIOption.getValue({commandLine}).value;

	const chromiumOptions: Required<ChromiumOptions> = {
		flags: BrowserSafeApis.options.chromiumFlagsOption.getValue({
			commandLine,
		}).value,
		features: BrowserSafeApis.options.chromiumFeaturesOption.getValue({
			commandLine,
		}).value,
		blinkFeatures: BrowserSafeApis.options.chromiumBlinkFeaturesOption.getValue(
			{commandLine},
		).value,
		disableWebSecurity,
		enableMultiProcessOnLinux: enableMultiprocessOnLinuxOption.getValue({
			commandLine,
		}).value,
		gl: glOption.getValue({commandLine}).value,
		headless: headlessOption.getValue({commandLine}).value,
		ignoreCertificateErrors,
		userAgent,
		darkMode,
	};

	const keyboardShortcutsEnabled = keyboardShortcutsOption.getValue({
		commandLine,
	}).value;
	const rspack = rspackOption.getValue({commandLine}).value;
	const shouldCache = bundleCacheOption.getValue({
		commandLine,
	}).value;

	const {urlOrBundle: bundled, cleanup: cleanupBundle} =
		await bundleOnCliOrTakeServeUrl({
			getRenderDefaults: () => getRenderDefaults(logLevel, commandLine, 'both'),
			remotionRoot,
			fullPath: file,
			publicDir,
			onProgress: () => undefined,
			indentOutput: false,
			logLevel,
			onDirectoryCreated: (dir) => {
				registerCleanupJob(`Delete ${dir}`, () =>
					RenderInternals.deleteDirectory(dir),
				);
			},
			quietProgress: false,
			quietFlag: quiet,
			outDir: null,
			// Not needed for compositions
			gitSource: null,
			bufferStateDelayInMilliseconds: null,
			maxTimelineTracks: null,
			publicPath,
			audioLatencyHint,
			askAIEnabled,
			keyboardShortcutsEnabled,
			rspack,
			shouldCache,
			bundlerOverride: null,
			rspackOverride: null,
			webpackOverride: null,
		});

	registerCleanupJob(`Cleanup bundle`, () => cleanupBundle());

	const compositions = await RenderInternals.internalGetCompositions({
		serveUrlOrWebpackUrl: bundled,
		browserExecutable,
		chromiumOptions,
		envVariables,
		serializedInputPropsWithCustomSchema:
			NoReactInternals.serializeJSONWithSpecialTypes({
				data: inputProps,
				staticBase: null,
				indent: undefined,
			}).serializedString,
		timeoutInMilliseconds,
		port: getRendererPortFromConfigFileAndCliFlag(commandLine),
		indent: false,
		onBrowserLog: null,
		puppeteerInstance: undefined,
		logLevel,
		server: undefined,
		offthreadVideoCacheSizeInBytes,
		offthreadVideoThreads,
		binariesDirectory,
		onBrowserDownload: defaultBrowserDownloadProgress({
			indent: false,
			logLevel,
			quiet,
			onProgress: () => undefined,
		}),
		chromeMode,
		mediaCacheSizeInBytes,
		preferredEffectBackend,
		onLog: RenderInternals.defaultOnLog,
	});

	printCompositions(compositions, logLevel, quiet);
};
