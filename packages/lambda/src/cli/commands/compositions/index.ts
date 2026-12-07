import {CliInternals} from '@remotion/cli';
import {
	LambdaClientInternals,
	getCompositionsOnLambda,
} from '@remotion/lambda-client';
import {BINARY_NAME} from '@remotion/lambda-client/constants';
import type {ChromiumOptions, LogLevel} from '@remotion/renderer';
import {BrowserSafeApis} from '@remotion/renderer/client';
import type {LambdaCommandLine} from '../../args';
import {getAwsRegion} from '../../get-aws-region';
import {findFunctionName} from '../../helpers/find-function-name';
import {quit} from '../../helpers/quit';
import {Log} from '../../log';
import {COMPOSITIONS_COMMAND} from '../command-names';

export {COMPOSITIONS_COMMAND} from '../command-names';

const {
	enableMultiprocessOnLinuxOption,
	glOption,
	delayRenderTimeoutInMillisecondsOption,
	headlessOption,
	darkModeOption,
	userAgentOption,
	disableWebSecurityOption,
	ignoreCertificateErrorsOption,
} = BrowserSafeApis.options;

export const compositionsCommand = async ({
	commandLine,
	args,
	logLevel,
}: {
	commandLine: LambdaCommandLine;
	args: string[];
	logLevel: LogLevel;
}) => {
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
			`${BINARY_NAME} ${COMPOSITIONS_COMMAND} <serve-url>`,
		);
		quit(1);
	}

	const {envVariables, inputProps} = CliInternals.getCliOptions(
		{
			isStill: false,
			logLevel,
			indent: false,
		},
		commandLine,
	);

	const userAgent = userAgentOption.getValue({commandLine}).value;
	const disableWebSecurity = disableWebSecurityOption.getValue({
		commandLine,
	}).value;
	const ignoreCertificateErrors = ignoreCertificateErrorsOption.getValue({
		commandLine,
	}).value;
	const enableMultiProcessOnLinux = enableMultiprocessOnLinuxOption.getValue({
		commandLine,
	}).value;
	const gl = glOption.getValue({commandLine}).value;
	const puppeteerTimeout = delayRenderTimeoutInMillisecondsOption.getValue({
		commandLine,
	}).value;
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

	const region = getAwsRegion(commandLine);
	LambdaClientInternals.validateServeUrl(serveUrl);
	const functionName = await findFunctionName({logLevel, commandLine});

	const comps = await getCompositionsOnLambda({
		preferredEffectBackend:
			BrowserSafeApis.options.preferredEffectBackendOption.getValue({
				commandLine,
			}).value,
		functionName,
		serveUrl,
		inputProps,
		region,
		chromiumOptions,
		envVariables,
		logLevel,
		timeoutInMilliseconds: puppeteerTimeout,
		forceBucketName: commandLine['force-bucket-name'],
		requestHandler: null,
	});

	CliInternals.printCompositions(
		comps,
		logLevel,
		CliInternals.quietFlagProvided(commandLine),
	);
};
