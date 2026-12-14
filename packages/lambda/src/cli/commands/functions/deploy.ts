import {CliInternals} from '@remotion/cli';
import {LambdaClientInternals} from '@remotion/lambda-client';
import {
	DEFAULT_CLOUDWATCH_RETENTION_PERIOD,
	DEFAULT_EPHEMERAL_STORAGE_IN_MB,
	DEFAULT_MEMORY_SIZE,
	DEFAULT_TIMEOUT,
} from '@remotion/lambda-client/constants';
import type {LogLevel} from '@remotion/renderer';
import {BrowserSafeApis} from '@remotion/renderer/client';
import {VERSION} from 'remotion/version';
import {internalDeployFunction} from '../../../api/deploy-function';
import {validateCustomRoleArn} from '../../../shared/validate-custom-role-arn';
import {validateTimeout} from '../../../shared/validate-timeout';
import {validateVpcSecurityGroupIds} from '../../../shared/validate-vpc-security-group-ids';
import {validateVpcSubnetIds} from '../../../shared/validate-vpc-subnet-ids';
import type {LambdaCommandLine} from '../../args';
import {getAwsRegion} from '../../get-aws-region';
import {Log} from '../../log';

export const FUNCTIONS_DEPLOY_SUBCOMMAND = 'deploy';

export const functionsDeploySubcommand = async ({
	logLevel,
	commandLine,
}: {
	logLevel: LogLevel;
	commandLine: LambdaCommandLine;
}) => {
	const region = getAwsRegion(commandLine);
	const timeoutInSeconds = commandLine.timeout ?? DEFAULT_TIMEOUT;
	const memorySizeInMb = commandLine.memory ?? DEFAULT_MEMORY_SIZE;
	const diskSizeInMb = commandLine.disk ?? DEFAULT_EPHEMERAL_STORAGE_IN_MB;
	const customRoleArn = commandLine['custom-role-arn'] ?? undefined;
	const customLayerArns =
		commandLine['custom-layer-arns'] === undefined
			? null
			: commandLine['custom-layer-arns'].split(',').map((arn) => arn.trim());
	const createCloudWatchLogGroup = !commandLine['disable-cloudwatch'];
	const enableLambdaInsights =
		BrowserSafeApis.options.enableLambdaInsights.getValue({commandLine}).value;
	const cloudWatchLogRetentionPeriodInDays =
		commandLine['retention-period'] ?? DEFAULT_CLOUDWATCH_RETENTION_PERIOD;
	const enableV5Runtime = commandLine['enable-v5-runtime'] ?? undefined;
	if (enableV5Runtime) {
		Log.warn(
			{logLevel, indent: false},
			`The --enable-v5-runtime flag is now enabled by default and has no function anymore.`,
		);
	}
	const vpcSubnetIds = commandLine['vpc-subnet-ids'] ?? undefined;
	const vpcSecurityGroupIds =
		commandLine['vpc-security-group-ids'] ?? undefined;
	const runtimePreference = commandLine['runtime-preference'] ?? 'default';

	LambdaClientInternals.validateMemorySize(memorySizeInMb);
	validateTimeout(timeoutInSeconds);
	LambdaClientInternals.validateDiskSizeInMb(diskSizeInMb);
	validateCustomRoleArn(customRoleArn);
	validateVpcSubnetIds(vpcSubnetIds);
	validateVpcSecurityGroupIds(vpcSecurityGroupIds);
	if (!CliInternals.quietFlagProvided(commandLine)) {
		CliInternals.Log.info(
			{indent: false, logLevel},
			CliInternals.chalk.gray(
				`
Region = ${region}
Memory = ${memorySizeInMb}MB
Disk size = ${diskSizeInMb}MB
Timeout = ${timeoutInSeconds}sec
Version = ${VERSION}
CloudWatch Logging Enabled = ${createCloudWatchLogGroup}
CloudWatch Retention Period = ${cloudWatchLogRetentionPeriodInDays} days
Lambda Insights Enabled = ${enableLambdaInsights}
Custom Layers = ${customLayerArns === null ? 'Not specified' : customLayerArns.length}

				`.trim(),
			),
		);
		if (vpcSubnetIds) {
			CliInternals.Log.info(
				{indent: false, logLevel},
				`
VPC Subnet IDs = ${vpcSubnetIds}
VPC Security Group IDs = ${vpcSecurityGroupIds}
`.trim(),
			);
		}
	}

	const output = CliInternals.createOverwriteableCliOutput({
		quiet: CliInternals.quietFlagProvided(commandLine),
		cancelSignal: null,
		// No browser logs
		updatesDontOverwrite: false,
		indent: false,
		logLevel,
	});
	output.update('Deploying Lambda...', false);
	const {functionName, alreadyExisted} = await internalDeployFunction({
		functionName: commandLine['function-name'] ?? null,
		createCloudWatchLogGroup,
		region,
		timeoutInSeconds,
		memorySizeInMb,
		cloudWatchLogRetentionPeriodInDays,
		diskSizeInMb,
		customRoleArn,
		customLayerArns,
		enableLambdaInsights,
		indent: false,
		logLevel,
		vpcSubnetIds,
		vpcSecurityGroupIds,
		runtimePreference,
		requestHandler: null,
	});
	if (CliInternals.quietFlagProvided(commandLine)) {
		CliInternals.Log.info({indent: false, logLevel}, functionName);
	} else if (alreadyExisted) {
		output.update(`Already exists as ${functionName}`, true);
	} else {
		output.update(`Deployed as ${functionName}\n`, true);
	}
};
