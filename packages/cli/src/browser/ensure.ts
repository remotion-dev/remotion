import type {LogLevel} from '@remotion/renderer';
import {ensureBrowser} from '@remotion/renderer';
import {BrowserSafeApis} from '@remotion/renderer/client';
import {defaultBrowserDownloadProgress} from '../browser-download-bar';
import type {CommandLineFor} from '../command-flags';
import {Log} from '../log';
import {quietFlagProvided} from '../parsed-cli';

const {browserExecutableOption, chromeModeOption} = BrowserSafeApis.options;

export const ENSURE_COMMAND = 'ensure';

export const ensureCommand = async (
	logLevel: LogLevel,
	commandLine: CommandLineFor<'browser ensure'>,
) => {
	const indent = false;

	const status = await ensureBrowser({
		browserExecutable: browserExecutableOption.getValue({commandLine}).value,
		chromeMode: chromeModeOption.getValue({commandLine}).value,
		logLevel,
		onBrowserDownload: defaultBrowserDownloadProgress({
			indent,
			logLevel,
			quiet: quietFlagProvided(commandLine),
			onProgress: () => undefined,
		}),
	});

	if (status.type === 'no-browser') {
		throw new Error('should have downloaded browser');
	}

	if (status.type === 'user-defined-path') {
		Log.info({indent, logLevel}, `Has browser at ${status.path}`);
		return;
	}

	if (status.type === 'local-puppeteer-browser') {
		Log.info({indent, logLevel}, `Has browser at ${status.path}`);
	}
};
