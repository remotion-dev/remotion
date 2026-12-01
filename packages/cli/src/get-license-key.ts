import {BrowserSafeApis} from '@remotion/renderer/client';
import {parsedCli} from './parsed-cli';

export const getLicenseKey = (): string | null => {
	const {value} = BrowserSafeApis.options.licenseKeyOption.getValue({
		commandLine: parsedCli,
	});
	if (value === null) {
		return BrowserSafeApis.options.publicLicenseKeyOption.getValue({
			commandLine: parsedCli,
		}).value;
	}

	if (
		value !== 'free-license' &&
		(typeof value !== 'string' ||
			(!value.startsWith('rm_pub_') && !value.startsWith('rm_sec_')))
	) {
		throw new Error(
			'Invalid --license-key. Pass a public license key starting with "rm_pub_", a private license key starting with "rm_sec_", or "free-license" if you qualify for the Free License (https://remotion.dev/license).',
		);
	}

	return value;
};
