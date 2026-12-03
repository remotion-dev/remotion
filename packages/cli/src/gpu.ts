import type {ChromiumOptions, LogLevel} from '@remotion/renderer';
import {RenderInternals} from '@remotion/renderer';
import {BrowserSafeApis} from '@remotion/renderer/client';
import {defaultBrowserDownloadProgress} from './browser-download-bar';
import {chalk} from './chalk';
import type {CommandLineFor} from './command-flags';
import {Log} from './log';
import {quietFlagProvided} from './parsed-cli';

export const GPU_COMMAND = 'gpu';

const {
	enableMultiprocessOnLinuxOption,
	glOption,
	delayRenderTimeoutInMillisecondsOption,
	headlessOption,
	chromeModeOption,
	darkModeOption,
	browserExecutableOption,
	userAgentOption,
	disableWebSecurityOption,
	ignoreCertificateErrorsOption,
} = BrowserSafeApis.options;

export const gpuCommand = async (
	logLevel: LogLevel,
	commandLine: CommandLineFor<'gpu'>,
) => {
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
	const enableMultiProcessOnLinux = enableMultiprocessOnLinuxOption.getValue({
		commandLine,
	}).value;
	const gl = glOption.getValue({commandLine}).value;
	const puppeteerTimeout = delayRenderTimeoutInMillisecondsOption.getValue({
		commandLine,
	}).value;
	const headless = headlessOption.getValue({
		commandLine,
	}).value;
	const chromeMode = chromeModeOption.getValue({
		commandLine,
	}).value;
	const darkMode = darkModeOption.getValue({commandLine}).value;

	const onBrowserDownload = defaultBrowserDownloadProgress({
		quiet: quietFlagProvided(commandLine),
		indent: false,
		logLevel,
		onProgress: () => undefined,
	});

	await RenderInternals.internalEnsureBrowser({
		browserExecutable,
		indent: false,
		logLevel,
		onBrowserDownload,
		chromeMode,
		preferRequestedVersion: false,
	});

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

	const statuses = await RenderInternals.getChromiumGpuInformation({
		browserExecutable,
		indent: false,
		logLevel,
		chromiumOptions,
		timeoutInMilliseconds: puppeteerTimeout,
		onBrowserDownload,
		chromeMode,
		onLog: RenderInternals.defaultOnLog,
	});
	for (const {feature, status} of statuses) {
		Log.info({indent: false, logLevel}, `${feature}: ${colorStatus(status)}`);
	}
};

const colorStatus = (status: string) => {
	if (status === 'Enabled') {
		return chalk.green(status);
	}

	if (status === 'Hardware accelerated') {
		return chalk.green(status);
	}

	if (status === 'Disabled') {
		return chalk.red(status);
	}

	if (status === 'Software only. Hardware acceleration disabled') {
		return chalk.red(status);
	}

	if (status === 'Software only, hardware acceleration unavailable') {
		return chalk.red(status);
	}

	return status;
};
