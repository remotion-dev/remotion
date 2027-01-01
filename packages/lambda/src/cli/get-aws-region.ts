import {AwsRegion, LambdaClientInternals} from '@remotion/lambda-client';
import {DEFAULT_REGION} from '@remotion/lambda-client/constants';
import type {LambdaCommandLine} from './args';

export const getAwsRegion = (commandLine: LambdaCommandLine): AwsRegion => {
	if (commandLine.region) {
		LambdaClientInternals.validateAwsRegion(commandLine.region);
		return commandLine.region;
	}

	const envVariable =
		LambdaClientInternals.getEnvVariable('REMOTION_AWS_REGION') ??
		LambdaClientInternals.getEnvVariable('AWS_REGION');
	if (envVariable) {
		LambdaClientInternals.validateAwsRegion(envVariable);
		return envVariable;
	}

	return DEFAULT_REGION;
};
