import type {BrowserSafeApis} from '@remotion/renderer/client';
import {getDefaultOutLocation} from '@remotion/studio-server';

export type OutputOptionValue = ReturnType<
	typeof BrowserSafeApis.options.outputOption.getValue
>;

export const getUserPassedOutputLocation = (
	args: (string | number)[],
	uiPassedOutName: string | null,
	output: string | null,
) => {
	const filename = uiPassedOutName ?? args[0] ?? output;

	return filename ? String(filename) : null;
};

export const getOutputLocation = ({
	output,
	compositionId,
	defaultExtension,
	args,
	type,
	outputLocationFromUi,
	compositionDefaultOutName,
}: {
	output: OutputOptionValue;
	compositionId: string;
	outputLocationFromUi: string | null;
	compositionDefaultOutName: string | null;
	defaultExtension: string;
	args: (string | number)[];
	type: 'asset' | 'sequence';
}) => {
	if (typeof args[0] !== 'undefined' && output.source === 'cli') {
		throw new Error(
			'Both an output flag (--output) and an output location as a positional argument were passed. Please choose only one of the ways.',
		);
	}

	return (
		getUserPassedOutputLocation(args, outputLocationFromUi, output.value) ??
		getDefaultOutLocation({
			compositionName: compositionId,
			defaultExtension,
			type,
			compositionDefaultOutName,
		})
	);
};
