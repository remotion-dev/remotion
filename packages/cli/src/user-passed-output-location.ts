import {BrowserSafeApis} from '@remotion/renderer/client';
import {getDefaultOutLocation} from '@remotion/studio-server';
import {parsedCli} from './parsed-cli';

const {outputOption} = BrowserSafeApis.options;

export const getUserPassedOutputLocation = (
	args: (string | number)[],
	uiPassedOutName: string | null,
) => {
	const filename =
		uiPassedOutName ??
		args[0] ??
		outputOption.getValue({commandLine: parsedCli}).value;

	return filename ? String(filename) : null;
};

export const getOutputLocation = ({
	compositionId,
	defaultExtension,
	args,
	type,
	outputLocationFromUi,
	compositionDefaultOutName,
}: {
	compositionId: string;
	outputLocationFromUi: string | null;
	compositionDefaultOutName: string | null;
	defaultExtension: string;
	args: (string | number)[];
	type: 'asset' | 'sequence';
}) => {
	if (
		typeof args[0] !== 'undefined' &&
		typeof parsedCli[outputOption.cliFlag] !== 'undefined'
	) {
		throw new Error(
			'Both an output flag (--output) and an output location as a positional argument were passed. Please choose only one of the ways.',
		);
	}

	return (
		getUserPassedOutputLocation(args, outputLocationFromUi) ??
		getDefaultOutLocation({
			compositionName: compositionId,
			defaultExtension,
			type,
			compositionDefaultOutName,
		})
	);
};
