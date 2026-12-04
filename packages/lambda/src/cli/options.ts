import {BrowserSafeApis} from '@remotion/renderer/client';

const {cliBooleanOption, cliNumberOption, cliStringOption} = BrowserSafeApis;

const lambdaRegionOption = cliStringOption({
	cliFlag: 'region',
	name: 'AWS region',
	addedIn: '3.0.0',
	description: () => 'The AWS region in which to run the command.',
});

const lambdaPrivacyOption = cliStringOption({
	cliFlag: 'privacy',
	name: 'Render output privacy',
	addedIn: '3.0.0',
	description: () =>
		'Set the S3 access control for rendered output to public, private, or no-acl.',
});

const lambdaSitePrivacyOption = cliStringOption(
	{
		cliFlag: 'privacy',
		name: 'Site privacy',
		addedIn: '3.3.97',
		description: () =>
			'Set the S3 access control for a deployed site to public or no-acl.',
	},
	'lambda-site-privacy',
);

const lambdaMaxRetriesOption = cliNumberOption({
	cliFlag: 'max-retries',
	name: 'Maximum retries',
	addedIn: '3.0.0',
	description: () =>
		'Maximum number of times to retry a failed rendering chunk.',
});

const lambdaFramesPerLambdaOption = cliNumberOption({
	cliFlag: 'frames-per-lambda',
	name: 'Frames per Lambda invocation',
	addedIn: '3.0.0',
	description: () =>
		'Number of video frames for each Lambda invocation to render.',
});

const lambdaConcurrencyOption = cliNumberOption(
	{
		cliFlag: 'concurrency',
		name: 'Lambda render concurrency',
		addedIn: '4.0.322',
		description: () => 'Number of Lambda invocations to use for a render.',
	},
	'lambda-concurrency',
);

const lambdaConcurrencyPerLambdaOption = cliNumberOption({
	cliFlag: 'concurrency-per-lambda',
	name: 'Concurrency per Lambda invocation',
	addedIn: '3.0.30',
	description: () =>
		'Number of browser tabs each Lambda function uses to render frames in parallel.',
});

const lambdaOutputPrefixOption = cliStringOption({
	cliFlag: 'output-prefix',
	name: 'Image sequence output prefix',
	addedIn: '4.0.535',
	description: () =>
		'S3 key prefix under which to save the frames of an image sequence.',
});

const lambdaOutNameOption = cliStringOption({
	cliFlag: 'out-name',
	name: 'Output name',
	addedIn: '3.0.0',
	description: () => 'The key under which to save the rendered media in S3.',
});

const lambdaS3OutputProviderEndpointOption = cliStringOption({
	cliFlag: 's3-output-provider-endpoint',
	name: 'S3 output provider endpoint',
	addedIn: '4.0.488',
	description: () =>
		'The endpoint URL of an S3-compatible provider for rendered output.',
});

const lambdaS3OutputProviderRegionOption = cliStringOption({
	cliFlag: 's3-output-provider-region',
	name: 'S3 output provider region',
	addedIn: '4.0.488',
	description: () =>
		'The region to use when connecting to a custom S3-compatible output provider.',
});

const lambdaS3OutputProviderForcePathStyleOption = cliBooleanOption({
	cliFlag: 's3-output-provider-force-path-style',
	name: 'Use path-style URLs for the S3 output provider',
	addedIn: '4.0.488',
	description: () =>
		'Use path-style URLs for requests to a custom S3-compatible output provider.',
});

const lambdaWebhookOption = cliStringOption({
	cliFlag: 'webhook',
	name: 'Webhook URL',
	addedIn: '3.2.30',
	description: () => 'The URL to call when rendering finishes.',
});

const lambdaWebhookSecretOption = cliStringOption({
	cliFlag: 'webhook-secret',
	name: 'Webhook secret',
	addedIn: '3.2.30',
	description: () => 'The secret used to sign the webhook request.',
});

const lambdaFunctionNameOption = cliStringOption({
	cliFlag: 'function-name',
	name: 'Lambda function name',
	addedIn: '3.3.38',
	description: () => 'The name of the Lambda function to invoke or deploy.',
});

const lambdaRendererFunctionNameOption = cliStringOption({
	cliFlag: 'renderer-function-name',
	name: 'Renderer function name',
	addedIn: '3.3.38',
	description: () =>
		'The name of the Lambda function to use for rendering chunks.',
});

const lambdaForceBucketNameOption = cliStringOption({
	cliFlag: 'force-bucket-name',
	name: 'S3 bucket name',
	addedIn: '3.3.42',
	description: () => 'Specify the S3 bucket to use for the command.',
});

const lambdaForcePathStyleOption = cliBooleanOption({
	cliFlag: 'force-path-style',
	name: 'Use path-style S3 URLs',
	addedIn: '4.0.202',
	description: () => 'Use path-style URLs when sending requests to S3.',
});

const lambdaStorageClassOption = cliStringOption({
	cliFlag: 'storage-class',
	name: 'S3 storage class',
	addedIn: '4.0.305',
	description: () => 'The S3 storage class to use for the rendered output.',
});

const lambdaMemoryOption = cliNumberOption({
	cliFlag: 'memory',
	name: 'Lambda memory size',
	addedIn: '3.0.0',
	description: () =>
		'The amount of memory to allocate to the Lambda function, in megabytes.',
});

const lambdaDiskOption = cliNumberOption({
	cliFlag: 'disk',
	name: 'Lambda disk size',
	addedIn: '3.0.0',
	description: () =>
		'The amount of ephemeral storage to allocate to the Lambda function, in megabytes.',
});

const lambdaFunctionTimeoutOption = cliNumberOption(
	{
		cliFlag: 'timeout',
		name: 'Lambda function timeout',
		addedIn: '3.0.0',
		description: () =>
			'The maximum execution time of the deployed Lambda function, in seconds.',
	},
	'lambda-function-timeout',
);

const lambdaRetentionPeriodOption = cliNumberOption({
	cliFlag: 'retention-period',
	name: 'CloudWatch log retention period',
	addedIn: '3.0.0',
	description: () =>
		'Number of days to retain logs in the CloudWatch log group of the Lambda function.',
});

const lambdaDisableCloudwatchOption = cliBooleanOption({
	cliFlag: 'disable-cloudwatch',
	name: 'Disable CloudWatch logging',
	addedIn: '3.0.0',
	description: () =>
		'Skip creation of the CloudWatch log group when deploying the Lambda function.',
});

const lambdaCustomRoleArnOption = cliStringOption({
	cliFlag: 'custom-role-arn',
	name: 'Custom IAM role ARN',
	addedIn: '3.0.14',
	description: () =>
		'The ARN of the IAM execution role for the Lambda function.',
});

const lambdaCustomLayerArnsOption = cliStringOption({
	cliFlag: 'custom-layer-arns',
	name: 'Custom Lambda layer ARNs',
	addedIn: '4.0.510',
	description: () =>
		'A comma-separated list of Lambda layer version ARNs to use when deploying the function.',
});

const lambdaVpcSubnetIdsOption = cliStringOption({
	cliFlag: 'vpc-subnet-ids',
	name: 'VPC subnet IDs',
	addedIn: '4.0.160',
	description: () =>
		'A comma-separated list of VPC subnet IDs for the Lambda function.',
});

const lambdaVpcSecurityGroupIdsOption = cliStringOption({
	cliFlag: 'vpc-security-group-ids',
	name: 'VPC security group IDs',
	addedIn: '4.0.160',
	description: () =>
		'A comma-separated list of VPC security group IDs for the Lambda function.',
});

const lambdaRuntimePreferenceOption = cliStringOption({
	cliFlag: 'runtime-preference',
	name: 'Lambda runtime preference',
	addedIn: '4.0.205',
	description: () =>
		'Choose the bundled font and emoji runtime. Accepted values are default, apple-emojis, and cjk.',
});

const lambdaCompatibleOnlyOption = cliBooleanOption({
	cliFlag: 'compatible-only',
	name: 'List compatible resources',
	addedIn: '4.0.164',
	description: () =>
		'List only Lambda functions or sites compatible with the installed Remotion version.',
});

const lambdaForceOption = cliBooleanOption({
	cliFlag: 'force',
	name: 'Force the operation',
	addedIn: '3.0.0',
	description: () =>
		'Skip the confirmation prompt. When requesting a quota increase, proceed even if the current quota already exceeds the default.',
});

const lambdaSiteNameOption = cliStringOption({
	cliFlag: 'site-name',
	name: 'Site name',
	addedIn: '3.0.0',
	description: () => 'The name to give the site deployed to S3.',
});

const lambdaDefaultOnlyOption = cliBooleanOption({
	cliFlag: 'default-only',
	name: 'List default regions',
	addedIn: '3.3.11',
	description: () => 'List only AWS regions that are enabled by default.',
});

export const lambdaCliOptions = {
	lambdaCompatibleOnlyOption,
	lambdaConcurrencyOption,
	lambdaConcurrencyPerLambdaOption,
	lambdaCustomLayerArnsOption,
	lambdaCustomRoleArnOption,
	lambdaDefaultOnlyOption,
	lambdaDisableCloudwatchOption,
	lambdaDiskOption,
	lambdaForceBucketNameOption,
	lambdaForceOption,
	lambdaForcePathStyleOption,
	lambdaFramesPerLambdaOption,
	lambdaFunctionNameOption,
	lambdaFunctionTimeoutOption,
	lambdaMaxRetriesOption,
	lambdaMemoryOption,
	lambdaOutNameOption,
	lambdaOutputPrefixOption,
	lambdaPrivacyOption,
	lambdaRegionOption,
	lambdaRendererFunctionNameOption,
	lambdaRetentionPeriodOption,
	lambdaRuntimePreferenceOption,
	lambdaS3OutputProviderEndpointOption,
	lambdaS3OutputProviderForcePathStyleOption,
	lambdaS3OutputProviderRegionOption,
	lambdaSiteNameOption,
	lambdaSitePrivacyOption,
	lambdaStorageClassOption,
	lambdaVpcSecurityGroupIdsOption,
	lambdaVpcSubnetIdsOption,
	lambdaWebhookOption,
	lambdaWebhookSecretOption,
};
