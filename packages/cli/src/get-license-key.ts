import {BrowserSafeApis} from '@remotion/renderer/client';
import {getParsedCli} from './parsed-cli';

export const getLicenseKey = (
	commandLine: Record<string, unknown> = getParsedCli(),
): string | null => {
	const {value} = BrowserSafeApis.options.licenseKeyOption.getValue({
		commandLine,
	});
	if (value === null) {
		return BrowserSafeApis.options.publicLicenseKeyOption.getValue({
			commandLine,
		}).value;
	}

	if (
		value !== 'free-license' &&
		(typeof value !== 'string' || !value.startsWith('rm_sec_'))
	) {
		throw new Error(
			'Invalid --license-key. Pass a private license key starting with "rm_sec_", or "free-license" if you qualify for the Free License (https://remotion.dev/license). For a public license key, use --public-license-key.',
		);
	}

	return value;
};
