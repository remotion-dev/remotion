import {CliInternals} from '@remotion/cli';
import {BINARY_NAME} from '@remotion/lambda-client/constants';
import type {LogLevel} from '@remotion/renderer';
import {BrowserSafeApis} from '@remotion/renderer/client';
import {getLambdaCliOption, lambdaCommandFlags} from './cli-metadata';
import {
	COMPOSITIONS_COMMAND,
	FUNCTIONS_COMMAND,
	POLICIES_COMMAND,
	QUOTAS_COMMAND,
	REGIONS_COMMAND,
	RENDER_COMMAND,
	SITES_COMMAND,
	STILL_COMMAND,
} from './commands/command-names';

const packagejson = require('../../package.json');
const rendererOptions = Object.values(BrowserSafeApis.options);

type HelpOption = {
	flag: string;
	description: string;
};
export type PrintHelp = (
	selectedPath: readonly string[],
	logLevel: LogLevel,
) => void;

const flagSyntax: Readonly<Record<string, string>> = {
	region: '--region <region>',
	privacy: '--privacy <public|private|no-acl>',
	'max-retries': '--max-retries <count>',
	'frames-per-lambda': '--frames-per-lambda <count>',
	'concurrency-per-lambda': '--concurrency-per-lambda <count>',
	'output-prefix': '--output-prefix <prefix>',
	'out-name': '--out-name <key>',
	's3-output-provider-endpoint': '--s3-output-provider-endpoint <url>',
	's3-output-provider-region': '--s3-output-provider-region <region>',
	webhook: '--webhook <url>',
	'webhook-secret': '--webhook-secret <secret>',
	'function-name': '--function-name <name>',
	'renderer-function-name': '--renderer-function-name <name>',
	'force-bucket-name': '--force-bucket-name <name>',
	'storage-class': '--storage-class <class>',
	memory: '--memory <megabytes>',
	disk: '--disk <megabytes>',
	'retention-period': '--retention-period <days>',
	'custom-role-arn': '--custom-role-arn <arn>',
	'custom-layer-arns': '--custom-layer-arns <arns>',
	'vpc-subnet-ids': '--vpc-subnet-ids <ids>',
	'vpc-security-group-ids': '--vpc-security-group-ids <ids>',
	'runtime-preference': '--runtime-preference <default|apple-emojis|cjk>',
	yes: '--yes, -y',
	force: '--force, -f',
	'site-name': '--site-name <name>',
	'lambda-site-privacy': '--privacy <public|no-acl>',
	'lambda-function-timeout': '--timeout <seconds>',
};

const options = (
	command: keyof typeof lambdaCommandFlags,
	descriptionOverrides: Record<string, string> = {},
	imageFormat: 'video' | 'still' | null = null,
): (HelpOption & {optionIds: readonly string[]})[] => {
	return (
		lambdaCommandFlags[command]
			// Only accepted to print the existing deprecation notice.
			.filter((flag) => flag !== 'enable-v5-runtime')
			.map((flag) => {
				if (flag === 'quiet') {
					return {
						flag: '--quiet, -q',
						description: 'Reduce console output.',
						optionIds: [],
					};
				}

				const lambdaOption = getLambdaCliOption(command, flag);
				const option =
					lambdaOption ??
					(flag === 'image-format'
						? imageFormat === 'video'
							? BrowserSafeApis.options.videoImageFormatOption
							: BrowserSafeApis.options.stillImageFormatOption
						: rendererOptions.find((candidate) => candidate.cliFlag === flag));
				if (!option) {
					throw new Error(`No Lambda CLI help metadata exists for --${flag}`);
				}

				const description = lambdaOption?.description('cli');
				const help = CliInternals.makeCommandHelpOption({
					option,
					description:
						descriptionOverrides[flag] ??
						(typeof description === 'string' ? description : undefined),
				});
				return {
					...help,
					flag: flagSyntax[option.id] ?? help.flag,
					optionIds: [option.id],
				};
			})
	);
};

export const lambdaCommandHelp = [
	{
		path: [],
		args: ' <command>',
		description: 'Control Remotion Lambda.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli',
		options: options('lambda'),
	},
	{
		path: [RENDER_COMMAND],
		args: ' <serve-url> [<composition-id>] [<output-location>]',
		description: 'Render a video in the cloud.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/render',
		options: options(
			'lambda render',
			{
				'image-format': 'Video Image Format',
				'license-key': 'Private license key or "free-license".',
				'public-license-key':
					'Public license key or "free-license". Overrides Config.setPublicLicenseKey().',
				'is-production':
					'Report this render as production. Defaults to false (development).',
				port: 'Set a custom port when selecting a composition interactively.',
				'separate-audio-to':
					'Save the mixed audio as a separate file in the render bucket and omit audio from the video.',
			},
			'video',
		),
	},
	{
		path: [STILL_COMMAND],
		args: ' <serve-url> [<composition-id>] [<output-location>]',
		description: 'Render a still image in the cloud.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/still',
		options: options(
			'lambda still',
			{
				port: 'Set a custom port when selecting a composition interactively.',
				'license-key': 'Deprecated for still renders.',
				'is-production': 'Deprecated for still renders.',
			},
			'still',
		),
	},
	{
		path: [COMPOSITIONS_COMMAND],
		args: ' <serve-url>',
		description: 'Print composition IDs from a serve URL.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/compositions',
		options: options('lambda compositions'),
	},
	{
		path: [FUNCTIONS_COMMAND],
		args: ' <command>',
		description: 'Deploy and manage AWS Lambda functions.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/functions',
		options: options('lambda functions'),
	},
	{
		path: [FUNCTIONS_COMMAND, 'deploy'],
		args: '',
		description: 'Deploy a Lambda function.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/functions/deploy',
		options: options('lambda functions deploy'),
	},
	{
		path: [FUNCTIONS_COMMAND, 'ls'],
		args: '',
		description: 'List deployed Lambda functions.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/functions/ls',
		options: options('lambda functions ls'),
	},
	{
		path: [FUNCTIONS_COMMAND, 'rm'],
		args: ' <function-name...>',
		description: 'Delete one or more Lambda functions.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/functions/rm',
		options: options('lambda functions rm'),
	},
	{
		path: [FUNCTIONS_COMMAND, 'rmall'],
		args: '',
		description: 'Delete all Lambda functions.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/functions/rmall',
		options: options('lambda functions rmall'),
	},
	{
		path: [SITES_COMMAND],
		args: ' <command>',
		description: 'Deploy and manage Remotion projects.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/sites',
		options: options('lambda sites'),
	},
	{
		path: [SITES_COMMAND, 'create'],
		args: ' [<entry-point>]',
		description: 'Deploy a Remotion project.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/sites/create',
		options: options('lambda sites create'),
	},
	{
		path: [SITES_COMMAND, 'ls'],
		args: '',
		description: 'List deployed Remotion projects.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/sites/ls',
		options: options('lambda sites ls'),
	},
	{
		path: [SITES_COMMAND, 'rm'],
		args: ' <site-id...>',
		description: 'Delete one or more Remotion projects.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/sites/rm',
		options: options('lambda sites rm'),
	},
	{
		path: [SITES_COMMAND, 'rmall'],
		args: '',
		description: 'Delete all Remotion projects.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/sites/rmall',
		options: options('lambda sites rmall'),
	},
	{
		path: [POLICIES_COMMAND],
		args: ' <role | user | validate>',
		description: 'View and validate AWS policy files.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/policies',
		options: options('lambda policies'),
	},
	{
		path: [POLICIES_COMMAND, 'role'],
		args: '',
		description: 'Print the required AWS role policy.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/policies',
		options: options('lambda policies role'),
	},
	{
		path: [POLICIES_COMMAND, 'user'],
		args: '',
		description: 'Print the required AWS user policy.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/policies',
		options: options('lambda policies user'),
	},
	{
		path: [POLICIES_COMMAND, 'validate'],
		args: '',
		description: 'Validate the current AWS policies.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/policies',
		options: options('lambda policies validate'),
	},
	{
		path: [REGIONS_COMMAND],
		args: '',
		description: 'Show the supported AWS regions.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/regions',
		options: options('lambda regions'),
	},
	{
		path: [QUOTAS_COMMAND],
		args: '',
		description: 'Show the AWS service quotas.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/quotas',
		options: options('lambda quotas'),
	},
	{
		path: [QUOTAS_COMMAND, 'increase'],
		args: '',
		description: 'Request an increase to the AWS service quotas.',
		documentation: 'https://www.remotion.dev/docs/lambda/cli/quotas',
		options: options('lambda quotas increase'),
	},
] satisfies Parameters<typeof CliInternals.getCommandHelp>[0]['commands'];

export const getLambdaHelp = (selectedPath: readonly string[]) => {
	return CliInternals.getCommandHelp({
		binaryName: BINARY_NAME,
		commands: lambdaCommandHelp,
		selectedPath,
		rootDocumentation: 'https://www.remotion.dev/docs/lambda/cli',
	});
};

export const printHelp: PrintHelp = (selectedPath, logLevel) => {
	if (selectedPath.length === 0) {
		CliInternals.Log.info(
			{indent: false, logLevel},
			`${BINARY_NAME} ${
				packagejson.version
			} © ${new Date().getFullYear()} The Remotion developers`,
		);
	}

	const lines = getLambdaHelp(selectedPath);
	for (const line of selectedPath.length === 0 ? lines : lines.slice(1)) {
		CliInternals.Log.info({indent: false, logLevel}, line);
	}
};
