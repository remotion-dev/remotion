import type {BrowserSafeApis} from '@remotion/renderer/client';
import {lambdaCliOptions} from './options';

export {lambdaCliOptions};

const configAndLogFlags = ['config', 'log'] as const;

const optionsById = new Map(
	Object.values(lambdaCliOptions).map((option): [string, typeof option] => [
		option.id,
		option,
	]),
);

export const getLambdaCliOption = (command: string, flag: string) => {
	if (flag === 'timeout' && command === 'lambda functions deploy') {
		return lambdaCliOptions.lambdaFunctionTimeoutOption;
	}

	if (flag === 'privacy' && command === 'lambda sites create') {
		return lambdaCliOptions.lambdaSitePrivacyOption;
	}

	return optionsById.get(flag === 'concurrency' ? 'lambda-concurrency' : flag);
};

const regionFlags = [...configAndLogFlags, 'region'] as const;
const deleteFunctionFlags = [...regionFlags, 'yes', 'force', 'quiet'] as const;
const deleteSiteFlags = [
	...regionFlags,
	'yes',
	'force',
	'force-bucket-name',
] as const;

const renderAndStillFlags = [
	...configAndLogFlags,
	'region',
	'props',
	'port',
	'privacy',
	'max-retries',
	'jpeg-quality',
	'image-format',
	'scale',
	'env-file',
	'timeout',
	'out-name',
	's3-output-provider-endpoint',
	's3-output-provider-region',
	's3-output-provider-force-path-style',
	'height',
	'width',
	'fps',
	'duration',
	'function-name',
	'force-bucket-name',
	'browser-executable',
	'ignore-certificate-errors',
	'chromium-flags',
	'chromium-features',
	'chromium-blink-features',
	'disable-web-security',
	'disable-headless',
	'dark-mode',
	'gl',
	'enable-multiprocess-on-linux',
	'user-agent',
	'media-cache-size-in-bytes',
	'preferred-effect-backend',
	'offthreadvideo-cache-size-in-bytes',
	'offthreadvideo-video-threads',
	'delete-after',
	'force-path-style',
	'storage-class',
	'license-key',
	'is-production',
	'binaries-directory',
	'quiet',
] as const;

type LambdaFlag =
	| (typeof BrowserSafeApis.options)[keyof typeof BrowserSafeApis.options]['cliFlag']
	| (typeof lambdaCliOptions)[keyof typeof lambdaCliOptions]['cliFlag']
	| 'quiet'
	| 'enable-v5-runtime';

export const lambdaCommandFlags = {
	lambda: configAndLogFlags,
	'lambda render': [
		...renderAndStillFlags,
		'enable-cancellation',
		'frames-per-lambda',
		'concurrency',
		'chunks',
		'concurrency-per-lambda',
		'muted',
		'codec',
		'audio-codec',
		'audio-bitrate',
		'video-bitrate',
		'buffer-size',
		'max-rate',
		'prores-profile',
		'prores-bits-per-macroblock',
		'x264-preset',
		'gop',
		'disable-shared-memory-capture',
		'crf',
		'pixel-format',
		'frames',
		'every-nth-frame',
		'number-of-gif-loops',
		'separate-audio-to',
		'output-prefix',
		'sequence',
		'image-sequence-pattern',
		'overwrite',
		'webhook',
		'webhook-secret',
		'renderer-function-name',
		'webhook-custom-data',
		'color-space',
		'prefer-lossless',
		'metadata',
		'sample-rate',
		'public-license-key',
	],
	'lambda still': [...renderAndStillFlags, 'frame'],
	'lambda compositions': [
		...configAndLogFlags,
		'preferred-effect-backend',
		'region',
		'function-name',
		'props',
		'env-file',
		'timeout',
		'ignore-certificate-errors',
		'chromium-flags',
		'chromium-features',
		'chromium-blink-features',
		'disable-web-security',
		'dark-mode',
		'disable-headless',
		'gl',
		'enable-multiprocess-on-linux',
		'quiet',
		'force-bucket-name',
		'user-agent',
	],
	'lambda functions': configAndLogFlags,
	'lambda functions deploy': [
		...configAndLogFlags,
		'region',
		'function-name',
		'memory',
		'disk',
		'timeout',
		'disable-cloudwatch',
		'retention-period',
		'enable-lambda-insights',
		'custom-role-arn',
		'custom-layer-arns',
		'quiet',
		'vpc-subnet-ids',
		'vpc-security-group-ids',
		'runtime-preference',
		'enable-v5-runtime',
	],
	'lambda functions ls': [
		...configAndLogFlags,
		'compatible-only',
		'region',
		'quiet',
	],
	'lambda functions rm': deleteFunctionFlags,
	'lambda functions rmall': deleteFunctionFlags,
	'lambda sites': configAndLogFlags,
	'lambda sites create': [
		...configAndLogFlags,
		'region',
		'site-name',
		'force-bucket-name',
		'privacy',
		'public-dir',
		'enable-folder-expiry',
		'throw-if-site-exists',
		'disable-git-source',
		'force-path-style',
		'bundle-cache',
		'rspack',
		'disable-ask-ai',
		'disable-keyboard-shortcuts',
		'quiet',
	],
	'lambda sites ls': [
		...configAndLogFlags,
		'region',
		'quiet',
		'compatible-only',
	],
	'lambda sites rm': deleteSiteFlags,
	'lambda sites rmall': deleteSiteFlags,
	'lambda policies': configAndLogFlags,
	'lambda policies role': regionFlags,
	'lambda policies user': regionFlags,
	'lambda policies validate': regionFlags,
	'lambda regions': [...configAndLogFlags, 'default-only'],
	'lambda quotas': regionFlags,
	'lambda quotas increase': [...configAndLogFlags, 'region', 'yes', 'force'],
} as const satisfies Record<string, readonly LambdaFlag[]>;

const lambdaOptions = Object.values(lambdaCliOptions);
const stringFlags = [
	'_',
	'config',
	'props',
	'env-file',
	'public-dir',
	'webhook-custom-data',
	'chunks',
	'user-agent',
	'browser-executable',
	'binaries-directory',
	'separate-audio-to',
	'image-sequence-pattern',
	'license-key',
	'public-license-key',
	...lambdaOptions
		.filter((option) => typeof option.type === 'string')
		.map((option) => option.cliFlag),
];

const booleanFlags = [
	'f',
	'enable-v5-runtime',
	...lambdaOptions
		.filter((option) => typeof option.type === 'boolean')
		.map((option) => option.cliFlag),
];

export const lambdaCliMetadata = {
	commandFlags: lambdaCommandFlags,
	stringFlags,
	booleanFlags,
	aliases: {q: 'quiet', y: 'yes', f: 'force'},
	getRequiredOperands: (name: string) => {
		if (name === 'lambda render' || name === 'lambda still') {
			return 2;
		}

		return name === 'lambda compositions' ? 1 : 0;
	},
	getOption: getLambdaCliOption,
};
