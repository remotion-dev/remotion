import path from 'path';
import {CliInternals} from '@remotion/cli';
import {ConfigInternals} from '@remotion/cli/config';
import {LambdaClientInternals} from '@remotion/lambda-client';
import {
	BINARY_NAME,
	DEFAULT_MAX_RETRIES,
	DEFAULT_OUTPUT_PRIVACY,
} from '@remotion/lambda-client/constants';
import {LicensingInternals} from '@remotion/licensing';
import type {ChromiumOptions, LogLevel} from '@remotion/renderer';
import {RenderInternals} from '@remotion/renderer';
import {BrowserSafeApis} from '@remotion/renderer/client';
import {NoReactInternals} from 'remotion/no-react';
import {internalDownloadMedia} from '../../api/download-media';
import {validateOutputPath} from '../../shared/validate-output-path';
import {validateMaxRetries} from '../../shared/validate-retries';
import type {LambdaCommandLine} from '../args';
import {getAwsRegion} from '../get-aws-region';
import {findFunctionName} from '../helpers/find-function-name';
import {
	getS3OutputProviderFromCli,
	makeOutNameWithCustomCredentials,
} from '../helpers/get-s3-output-provider-from-cli';
import {quit} from '../helpers/quit';
import {Log} from '../log';
import {STILL_COMMAND} from './command-names';
import {makeArtifactProgress} from './render/progress';

const {
	offthreadVideoCacheSizeInBytesOption,
	offthreadVideoThreadsOption,
	scaleOption,
	deleteAfterOption,
	jpegQualityOption,
	enableMultiprocessOnLinuxOption,
	glOption,
	headlessOption,
	delayRenderTimeoutInMillisecondsOption,
	binariesDirectoryOption,
	mediaCacheSizeInBytesOption,
	preferredEffectBackendOption,
	darkModeOption,
	browserExecutableOption,
	userAgentOption,
	disableWebSecurityOption,
	ignoreCertificateErrorsOption,
	overrideHeightOption,
	overrideWidthOption,
	overrideFpsOption,
	overrideDurationOption,
} = BrowserSafeApis.options;

const {
	determineFinalStillImageFormat,
	chalk,
	getCliOptions,
	formatBytes,
	getCompositionWithDimensionOverride,
} = CliInternals;

export {STILL_COMMAND} from './command-names';

export const stillCommand = async ({
	commandLine,
	args,
	remotionRoot,
	logLevel,
}: {
	commandLine: LambdaCommandLine;
	args: string[];
	remotionRoot: string;
	logLevel: LogLevel;
}) => {
	const licenseKey =
		commandLine[BrowserSafeApis.options.licenseKeyOption.cliFlag];
	LicensingInternals.logDeprecatedStillRenderLicenseKey({
		licenseKey: typeof licenseKey === 'string' ? licenseKey : null,
		api: 'remotion lambda still',
		option: '--license-key',
		logLevel,
	});

	const serveUrl = args[0];

	if (!serveUrl) {
		Log.error({indent: false, logLevel}, 'No serve URL passed.');
		Log.info(
			{indent: false, logLevel},
			'Pass an additional argument specifying a URL where your Remotion project is hosted.',
		);
		Log.info({indent: false, logLevel});
		Log.info(
			{indent: false, logLevel},
			`${BINARY_NAME} ${STILL_COMMAND} <serve-url> <composition-id>  [output-location]`,
		);
		quit(1);
	}

	const downloadName = args[2] ?? null;
	if (downloadName) {
		validateOutputPath({outputPath: downloadName, type: 'file'});
	}

	const {envVariables, inputProps, stillFrame} = getCliOptions(
		{
			isStill: true,
			logLevel,
			indent: false,
		},
		commandLine,
	);

	const height = overrideHeightOption.getValue({commandLine}).value;
	const width = overrideWidthOption.getValue({commandLine}).value;
	const fps = overrideFpsOption.getValue({commandLine}).value;
	const durationInFrames = overrideDurationOption.getValue({commandLine}).value;

	const browserExecutable = browserExecutableOption.getValue({
		commandLine,
	}).value;
	const userAgent = userAgentOption.getValue({commandLine}).value;
	const disableWebSecurity = disableWebSecurityOption.getValue({
		commandLine,
	}).value;
	const ignoreCertificateErrors = ignoreCertificateErrorsOption.getValue({
		commandLine,
	}).value;

	const region = getAwsRegion(commandLine);
	let composition = args[1];

	const enableMultiProcessOnLinux = enableMultiprocessOnLinuxOption.getValue({
		commandLine,
	}).value;
	const gl = glOption.getValue({commandLine}).value;
	const headless = headlessOption.getValue({commandLine}).value;
	const darkMode = darkModeOption.getValue({commandLine}).value;
	const chromiumOptions: Required<ChromiumOptions> = {
		flags: BrowserSafeApis.options.chromiumFlagsOption.getValue({commandLine})
			.value,
		features: BrowserSafeApis.options.chromiumFeaturesOption.getValue({
			commandLine,
		}).value,
		blinkFeatures: BrowserSafeApis.options.chromiumBlinkFeaturesOption.getValue(
			{commandLine},
		).value,
		disableWebSecurity,
		enableMultiProcessOnLinux,
		gl,
		headless,
		ignoreCertificateErrors,
		userAgent,
		darkMode,
	};

	const timeoutInMilliseconds = delayRenderTimeoutInMillisecondsOption.getValue(
		{commandLine},
	).value;
	const offthreadVideoCacheSizeInBytes =
		offthreadVideoCacheSizeInBytesOption.getValue({commandLine}).value;
	const offthreadVideoThreads = offthreadVideoThreadsOption.getValue({
		commandLine,
	}).value;
	const binariesDirectory = binariesDirectoryOption.getValue({
		commandLine,
	}).value;
	const mediaCacheSizeInBytes = mediaCacheSizeInBytesOption.getValue({
		commandLine,
	}).value;
	const preferredEffectBackend = preferredEffectBackendOption.getValue({
		commandLine,
	}).value;

	if (!composition) {
		Log.info(
			{indent: false, logLevel},
			'No compositions passed. Fetching compositions...',
		);

		LambdaClientInternals.validateServeUrl(serveUrl);

		if (!serveUrl.startsWith('https://') && !serveUrl.startsWith('http://')) {
			throw Error(
				'Passing the shorthand serve URL without a composition ID is currently not supported.\n Make sure to pass a composition ID after the shorthand serve URL or pass the complete serveURL without a composition ID to choose between all compositions.',
			);
		}

		const port =
			ConfigInternals.getRendererPortFromConfigFileAndCliFlag(commandLine);
		const server = await RenderInternals.prepareServer({
			offthreadVideoThreads: 1,
			indent: false,
			port,
			remotionRoot,
			logLevel,
			webpackConfigOrServeUrl: serveUrl,
			offthreadVideoCacheSizeInBytes,
			binariesDirectory,
			forceIPv4: false,
			sampleRate: 48000,
		});

		const indent = false;

		const {compositionId} = await getCompositionWithDimensionOverride({
			args: args.slice(1),
			compositionIdFromUi: null,
			indent,
			serveUrlOrWebpackUrl: serveUrl,
			logLevel,
			browserExecutable,
			chromiumOptions,
			envVariables,
			serializedInputPropsWithCustomSchema:
				NoReactInternals.serializeJSONWithSpecialTypes({
					indent: undefined,
					staticBase: null,
					data: inputProps,
				}).serializedString,
			port,
			puppeteerInstance: undefined,
			timeoutInMilliseconds,
			height,
			width,
			fps,
			durationInFrames,
			server,
			offthreadVideoCacheSizeInBytes,
			offthreadVideoThreads,
			binariesDirectory,
			onBrowserDownload: CliInternals.defaultBrowserDownloadProgress({
				indent,
				logLevel,
				quiet: CliInternals.quietFlagProvided(commandLine),
				onProgress: () => undefined,
			}),
			chromeMode: 'headless-shell',
			mediaCacheSizeInBytes: mediaCacheSizeInBytes,
			preferredEffectBackend: preferredEffectBackend,
		});
		composition = compositionId;
	}

	const outName = commandLine['out-name'];
	const s3OutputProvider = getS3OutputProviderFromCli({
		endpoint: commandLine['s3-output-provider-endpoint'],
		region: commandLine['s3-output-provider-region'],
		forcePathStyle:
			commandLine['s3-output-provider-force-path-style'] || undefined,
	});
	const resolvedOutName = makeOutNameWithCustomCredentials({
		bucketName: commandLine['force-bucket-name'],
		key: outName,
		s3OutputProvider,
	});

	const functionName = await findFunctionName({logLevel, commandLine});

	const maxRetries = commandLine['max-retries'] ?? DEFAULT_MAX_RETRIES;
	validateMaxRetries(maxRetries);

	const privacy = commandLine.privacy ?? DEFAULT_OUTPUT_PRIVACY;
	LambdaClientInternals.validatePrivacy(privacy, true);

	const {stillImageFormatOption} = BrowserSafeApis.options;

	const {format: imageFormat, source: imageFormatReason} =
		determineFinalStillImageFormat({
			downloadName,
			outName: outName ?? null,
			configuredImageFormat: stillImageFormatOption.getValue({commandLine})
				.value,
			isLambda: true,
			fromUi: null,
		});

	Log.info(
		{indent: false, logLevel},
		CliInternals.chalk.gray(
			`Function: ${CliInternals.makeHyperlink({text: functionName, fallback: functionName, url: LambdaClientInternals.getLambdaFunctionUrl({region, functionName})})}`,
		),
	);

	Log.info(
		{indent: false, logLevel},
		CliInternals.chalk.gray(
			`Image Format = ${imageFormat} (${imageFormatReason})`,
		),
	);

	const deleteAfter = deleteAfterOption.getValue({commandLine}).value;
	const scale = scaleOption.getValue({commandLine}).value;
	const jpegQuality = jpegQualityOption.getValue({commandLine}).value;

	const res = await LambdaClientInternals.internalRenderStillOnLambda({
		functionName,
		serveUrl,
		inputProps,
		imageFormat,
		composition,
		privacy,
		region,
		maxRetries,
		envVariables,
		frame: stillFrame,
		jpegQuality,
		logLevel,
		outName: resolvedOutName,
		chromiumOptions,
		timeoutInMilliseconds,
		scale,
		forceHeight: height,
		forceWidth: width,
		forceFps: fps,
		forceDurationInFrames: durationInFrames,
		onInit: ({cloudWatchLogs, lambdaInsightsUrl}) => {
			Log.verbose(
				{indent: false, logLevel},
				`${CliInternals.makeHyperlink({
					text: 'CloudWatch Logs',
					url: cloudWatchLogs,
					fallback: `CloudWatch Logs: ${cloudWatchLogs}`,
				})} (if enabled)`,
			);
			Log.verbose(
				{indent: false, logLevel},
				`${CliInternals.makeHyperlink({
					text: 'Lambda Insights',
					url: lambdaInsightsUrl,
					fallback: `Lambda Insights: ${lambdaInsightsUrl}`,
				})} (if enabled)`,
			);
		},
		deleteAfter: deleteAfter ?? null,
		storageClass: commandLine['storage-class'] ?? null,
		downloadBehavior: {type: 'play-in-browser'},
		forceBucketName: commandLine['force-bucket-name'] ?? null,
		forcePathStyle: commandLine['force-path-style'] ?? false,
		indent: false,
		offthreadVideoCacheSizeInBytes,
		offthreadVideoThreads: null,
		requestHandler: null,
		mediaCacheSizeInBytes,
		preferredEffectBackend,
	});
	Log.info(
		{indent: false, logLevel},
		CliInternals.chalk.gray(
			`Render ID: ${CliInternals.makeHyperlink({text: res.renderId, fallback: res.renderId, url: LambdaClientInternals.getS3RenderUrl({bucketName: res.bucketName, renderId: res.renderId, region})})}`,
		),
	);
	Log.info(
		{indent: false, logLevel},
		CliInternals.chalk.gray(
			`Bucket: ${CliInternals.makeHyperlink({text: res.bucketName, fallback: res.bucketName, url: LambdaClientInternals.getS3BucketUrl({region, bucketName: res.bucketName})})}`,
		),
	);

	const artifactProgress = makeArtifactProgress(res.artifacts);
	if (artifactProgress) {
		Log.info(
			{
				indent: false,
				logLevel,
			},
			makeArtifactProgress(res.artifacts),
		);
	}

	Log.info(
		{indent: false, logLevel},
		chalk.blue('+ S3'.padEnd(CliInternals.LABEL_WIDTH)),
		chalk.blue(
			CliInternals.makeHyperlink({
				fallback: res.url,
				url: res.url,
				text: res.outKey,
			}),
		),
		chalk.gray(formatBytes(res.sizeInBytes)),
	);

	if (downloadName) {
		const {outputPath, sizeInBytes} = await internalDownloadMedia({
			output: 'main',
			bucketName: res.bucketName,
			outPath: downloadName,
			region,
			renderId: res.renderId,
			logLevel,
			forcePathStyle: commandLine['force-path-style'] ?? false,
			signal: new AbortController().signal,
			customCredentials: s3OutputProvider,
			onProgress: () => undefined,
			requestHandler: null,
		});
		const relativePath = path.relative(process.cwd(), outputPath);
		Log.info(
			{indent: false, logLevel},
			chalk.blue('↓'.padEnd(CliInternals.LABEL_WIDTH)),
			chalk.blue(
				CliInternals.makeHyperlink({
					url: 'file://' + outputPath,
					text: relativePath,
					fallback: outputPath,
				}),
			),
			chalk.gray(formatBytes(sizeInBytes)),
		);
	}
};
