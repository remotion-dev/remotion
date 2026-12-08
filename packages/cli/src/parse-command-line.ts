import {BrowserSafeApis} from '@remotion/renderer/client';
import {Config} from './config';
import {removedCliFlags} from './parsed-cli';

const {doubleClickActionOption, licenseKeyOption} = BrowserSafeApis.options;

export const parseCommandLine = (commandLine: Record<string, unknown>) => {
	for (const [flag, message] of removedCliFlags) {
		if (flag === 'png' ? commandLine[flag] : commandLine[flag] !== undefined) {
			throw new Error(message);
		}
	}

	if (commandLine[doubleClickActionOption.cliFlag] !== undefined) {
		doubleClickActionOption.getValue({commandLine});
	}

	const {value: licenseKey, source} = licenseKeyOption.getValue({commandLine});
	if (
		source === 'cli' &&
		typeof licenseKey === 'string' &&
		licenseKey.startsWith('rm_pub_')
	) {
		Config.setPublicLicenseKey(licenseKey);
	}
};
