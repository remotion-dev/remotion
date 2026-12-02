import {LicensingInternals} from '@remotion/licensing';
import type {ChromiumOptions, LogLevel} from '@remotion/renderer';
import {BrowserSafeApis} from '@remotion/renderer/client';
import {NoReactInternals} from 'remotion/no-react';
import {registerCleanupJob} from './cleanup-before-quit';
import type {CommandLineFor} from './command-flags';
import {getRendererPortFromConfigFileAndCliFlag} from './config/preview-server';
import {convertEntryPointToServeUrl} from './convert-entry-point-to-serve-url';
import {findEntryPoint} from './entry-point';
import {getCliOptions} from './get-cli-options';
import {Log} from './log';
import {renderStillFlow} from './render-flows/still';

const {
	offthreadVideoCacheSizeInBytesOption,
	scaleOption,
	jpegQualityOption,
	enableMultiprocessOnLinuxOption,
	glOption,
	delayRenderTimeoutInMillisecondsOption,
	headlessOption,
	overwriteOption,
	binariesDirectoryOption,
	publicPathOption,
	publicDirOption,
	chromeModeOption,
	offthreadVideoThreadsOption,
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
	overrideHeightOption,
	overrideWidthOption,
	overrideFpsOption,
	overrideDurationOption,
	bundleCacheOption,
	licenseKeyOption,
} = BrowserSafeApis.options;

export const still = async (
	remotionRoot: string,
	args: string[],
	logLevel: LogLevel,
	commandLine: CommandLineFor<'still'>,
) => {
	const licenseKey = commandLine[licenseKeyOption.cliFlag];
	LicensingInternals.logDeprecatedStillRenderLicenseKey({
		licenseKey: typeof licenseKey === 'string' ? licenseKey : null,
		api: 'remotion still',
		option: '--license-key',
		logLevel,
	});
	const {
		file,
		remainingArgs,
		reason: entryPointReason,
	} = findEntryPoint({
		args,
		remotionRoot,
		logLevel,
		allowDirectory: true,
		firstArgCanBeCompositionId: true,
	});

	if (!file) {
		Log.error(
			{indent: false, logLevel},
			'No entry point specified. Pass more arguments:',
		);
		Log.error(
			{indent: false, logLevel},
			'   npx remotion render [entry-point] [composition-id] [out-name]',
		);
		Log.error(
			{indent: false, logLevel},
			'Documentation: https://www.remotion.dev/docs/render',
		);
		process.exit(1);
	}

	const fullEntryPoint = convertEntryPointToServeUrl(file);

	const {envVariables, inputProps, stillFrame} = getCliOptions(
		{isStill: true, logLevel, indent: false},
		commandLine,
	);

	const height = overrideHeightOption.getValue({
		commandLine,
	}).value;
	const width = overrideWidthOption.getValue({
		commandLine,
	}).value;
	const fps = overrideFpsOption.getValue({commandLine}).value;
	const durationInFrames = overrideDurationOption.getValue({
		commandLine,
	}).value;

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
	const jpegQuality = jpegQualityOption.getValue({
		commandLine,
	}).value;
	const scale = scaleOption.getValue({commandLine}).value;
	const enableMultiProcessOnLinux = enableMultiprocessOnLinuxOption.getValue({
		commandLine,
	}).value;
	const gl = glOption.getValue({commandLine}).value;
	const offthreadVideoCacheSizeInBytes =
		offthreadVideoCacheSizeInBytesOption.getValue({
			commandLine,
		}).value;
	const mediaCacheSizeInBytes = mediaCacheSizeInBytesOption.getValue({
		commandLine,
	}).value;
	const preferredEffectBackend = preferredEffectBackendOption.getValue({
		commandLine,
	}).value;
	const offthreadVideoThreads = offthreadVideoThreadsOption.getValue({
		commandLine,
	}).value;
	const puppeteerTimeout = delayRenderTimeoutInMillisecondsOption.getValue({
		commandLine,
	}).value;
	const headless = headlessOption.getValue({
		commandLine,
	}).value;
	const overwrite = overwriteOption.getValue(
		{
			commandLine,
		},
		true,
	).value;
	const binariesDirectory = binariesDirectoryOption.getValue({
		commandLine,
	}).value;
	const publicPath = publicPathOption.getValue({
		commandLine,
	}).value;
	const publicDir = publicDirOption.getValue({
		commandLine,
	}).value;
	const chromeMode = chromeModeOption.getValue({
		commandLine,
	}).value;
	const audioLatencyHint = audioLatencyHintOption.getValue({
		commandLine,
	}).value;
	const darkMode = darkModeOption.getValue({commandLine}).value;
	const askAIEnabled = askAIOption.getValue({commandLine}).value;
	const keyboardShortcutsEnabled = keyboardShortcutsOption.getValue({
		commandLine,
	}).value;
	const rspack = rspackOption.getValue({commandLine}).value;
	const shouldCache = bundleCacheOption.getValue({
		commandLine,
	}).value;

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
		enableMultiProcessOnLinux,
		gl,
		headless,
		ignoreCertificateErrors,
		userAgent,
		darkMode,
	};

	await renderStillFlow({
		commandLine,
		remotionRoot,
		entryPointReason,
		fullEntryPoint,
		remainingArgs,
		browser: 'chrome',
		browserExecutable,
		chromiumOptions,
		envVariables,
		height,
		width,
		fps,
		durationInFrames,
		serializedInputPropsWithCustomSchema:
			NoReactInternals.serializeJSONWithSpecialTypes({
				data: inputProps,
				indent: undefined,
				staticBase: null,
			}).serializedString,
		overwrite,
		port: getRendererPortFromConfigFileAndCliFlag(commandLine),
		publicDir,
		puppeteerTimeout,
		jpegQuality,
		scale,
		stillFrame,
		compositionIdFromUi: null,
		imageFormatFromUi: null,
		logLevel,
		onProgress: () => undefined,
		indent: false,
		addCleanupCallback: (label, c) => {
			registerCleanupJob(label, c);
		},
		cancelSignal: null,
		outputLocationFromUi: null,
		offthreadVideoCacheSizeInBytes,
		offthreadVideoThreads,
		binariesDirectory,
		publicPath,
		chromeMode,
		audioLatencyHint,
		mediaCacheSizeInBytes,
		preferredEffectBackend,
		askAIEnabled,
		keyboardShortcutsEnabled,
		rspack,
		shouldCache,
		bundlerOverride: null,
		rspackOverride: null,
		webpackOverride: null,
	});
};
