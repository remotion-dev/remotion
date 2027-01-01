import type {StorageClass} from '@aws-sdk/client-s3';
import type {_InternalCommandLineOptions} from '@remotion/cli';
import type {Privacy} from '@remotion/lambda-client';
import type {BrowserSafeApis} from '@remotion/renderer/client';
import type {AwsRegion, DeleteAfter, RuntimePreference} from '../client';

type LambdaCommandLineOptions = {
	help: boolean;
	region: AwsRegion;
	memory: number;
	disk: number;
	timeout: number;
	['retention-period']: number;
	y: boolean;
	yes: boolean;
	force: boolean;
	f: boolean;
	['default-only']: boolean;
	['site-name']: string | undefined;
	['disable-cloudwatch']: boolean;
	['enable-v5-runtime']: boolean;
	[BrowserSafeApis.options.enableLambdaInsights.cliFlag]: boolean;
	['max-retries']?: number;
	['frames-per-lambda']?: number;
	['concurrency']?: number;
	['concurrency-per-lambda']?: number;
	['out-name']: string | undefined;
	['output-prefix']: string | undefined;
	['s3-output-provider-endpoint']: string | undefined;
	['s3-output-provider-region']: AwsRegion | (string & {}) | undefined;
	['s3-output-provider-force-path-style']: boolean;
	['custom-role-arn']: string | undefined;
	['custom-layer-arns']: string | undefined;
	privacy: Privacy;
	webhook: string | undefined;
	['webhook-secret']: string | undefined;
	[BrowserSafeApis.options.webhookCustomDataOption.cliFlag]: string | undefined;
	[BrowserSafeApis.options.chunksOption.cliFlag]: string | undefined;
	['renderer-function-name']: string | undefined;
	['function-name']: string | undefined;
	['force-bucket-name']: string | undefined;
	[BrowserSafeApis.options.deleteAfterOption.cliFlag]: DeleteAfter | undefined;
	[BrowserSafeApis.options.folderExpiryOption.cliFlag]: boolean | undefined;
	['vpc-subnet-ids']: string | undefined;
	['vpc-security-group-ids']: string | undefined;
	['compatible-only']: boolean;
	['force-path-style']: boolean;
	['runtime-preference']: RuntimePreference;
	['storage-class']: StorageClass | undefined;
};

export type LambdaCommandLine = Partial<
	Omit<_InternalCommandLineOptions, keyof LambdaCommandLineOptions> &
		LambdaCommandLineOptions
>;
