import type {ChromiumOptions, LogLevel} from '@remotion/renderer';
import {BrowserSafeApis} from '@remotion/renderer/client';
import {NoReactInternals} from 'remotion/no-react';
import {registerCleanupJob} from './cleanup-before-quit';
import type {CommandLineFor} from './command-flags';
import {getRendererPortFromConfigFileAndCliFlag} from './config/preview-server';
import {convertEntryPointToServeUrl} from './convert-entry-point-to-serve-url';
import {findEntryPoint} from './entry-point';
import {getCliOptions} from './get-cli-options';
import {getLicenseKey} from './get-license-key';
import {Log} from './log';
import {quietFlagProvided} from './parsed-cli';
import {renderVideoFlow} from './render-flows/render';

const {
	x264Option,
	audioBitrateOption,
	offthreadVideoCacheSizeInBytesOption,
	scaleOption,
	crfOption,
	gopSizeOption,
	jpegQualityOption,
	videoBitrateOption,
	enforceAudioOption,
	mutedOption,
	colorSpaceOption,
	disallowParallelEncodingOption,
	disableSharedMemoryCaptureOption,
	enableMultiprocessOnLinuxOption,
	glOption,
	numberOfGifLoopsOption,
	encodingMaxRateOption,
	encodingBufferSizeOption,
	reproOption,
	delayRenderTimeoutInMillisecondsOption,
	headlessOption,
	overwriteOption,
	binariesDirectoryOption,
	forSeamlessAacConcatenationOption,
	separateAudioOption,
	audioCodecOption,
	publicPathOption,
	publicDirOption,
	metadataOption,
	hardwareAccelerationOption,
	chromeModeOption,
	offthreadVideoThreadsOption,
	audioLatencyHintOption,
	imageSequencePatternOption,
	mediaCacheSizeInBytesOption,
	preferredEffectBackendOption,
	darkModeOption,
	askAIOption,
	keyboardShortcutsOption,
	rspackOption,
	browserExecutableOption,
	everyNthFrameOption,
	userAgentOption,
	disableWebSecurityOption,
	ignoreCertificateErrorsOption,
	concurrencyOption,
	overrideHeightOption,
	overrideWidthOption,
	overrideFpsOption,
	overrideDurationOption,
	bundleCacheOption,
	sampleRateOption,
	isProductionOption,
} = BrowserSafeApis.options;

export const render = async (
	remotionRoot: string,
	args: (string | number)[],
	logLevel: LogLevel,
	commandLine: CommandLineFor<'render'>,
) => {
	const licenseKey = getLicenseKey(commandLine);
	const {
		file,
		remainingArgs,
		reason: entryPointReason,
	} = findEntryPoint({
		args,
		remotionRoot,
		logLevel,
		allowDirectory: true,
		firstArgCanBeCompositionId: true,
	});

	if (!file) {
		Log.error(
			{indent: false, logLevel},
			'No entry point specified. Pass more arguments:',
		);
		Log.error(
			{indent: false, logLevel},
			'   npx remotion render [entry-point] [composition-id] [out-name]',
		);
		Log.error(
			{indent: false, logLevel},
			'Documentation: https://www.remotion.dev/docs/render',
		);
		process.exit(1);
	}

	const fullEntryPoint = convertEntryPointToServeUrl(file);

	const {
		frameRange,
		selectedFrames,
		shouldOutputImageSequence,
		inputProps,
		envVariables,
		ffmpegOverride,
	} = getCliOptions(
		{
			isStill: false,
			logLevel,
			indent: false,
		},
		commandLine,
	);

	const concurrency = concurrencyOption.getValue({commandLine}).value;
	const height = overrideHeightOption.getValue({commandLine}).value;
	const width = overrideWidthOption.getValue({commandLine}).value;
	const fps = overrideFpsOption.getValue({commandLine}).value;
	const durationInFrames = overrideDurationOption.getValue({commandLine}).value;

	const browserExecutable = browserExecutableOption.getValue({
		commandLine,
	}).value;
	const everyNthFrame = everyNthFrameOption.getValue({commandLine}).value;
	if (selectedFrames !== null && everyNthFrame !== 1) {
		throw new Error(
			'Comma-separated `--frames` cannot be combined with `--every-nth-frame`.',
		);
	}

	const userAgent = userAgentOption.getValue({commandLine}).value;
	const disableWebSecurity = disableWebSecurityOption.getValue({
		commandLine,
	}).value;
	const ignoreCertificateErrors = ignoreCertificateErrorsOption.getValue({
		commandLine,
	}).value;
	const x264Preset = x264Option.getValue({commandLine}).value;
	const audioBitrate = audioBitrateOption.getValue({commandLine}).value;
	const offthreadVideoCacheSizeInBytes =
		offthreadVideoCacheSizeInBytesOption.getValue({commandLine}).value;
	const offthreadVideoThreads = offthreadVideoThreadsOption.getValue({
		commandLine,
	}).value;
	const scale = scaleOption.getValue({commandLine}).value;
	const jpegQuality = jpegQualityOption.getValue({commandLine}).value;
	const videoBitrate = videoBitrateOption.getValue({commandLine}).value;
	const enforceAudioTrack = enforceAudioOption.getValue({commandLine}).value;
	const muted = mutedOption.getValue({commandLine}).value;
	const colorSpace = colorSpaceOption.getValue({commandLine}).value;
	const disableSharedMemoryCapture = disableSharedMemoryCaptureOption.getValue({
		commandLine,
	}).value;
	const disallowParallelEncoding = disallowParallelEncodingOption.getValue({
		commandLine,
	}).value;
	const crfSetting = crfOption.getValue({commandLine});
	const crf = shouldOutputImageSequence ? null : crfSetting.value;
	const gopSize = shouldOutputImageSequence
		? null
		: gopSizeOption.getValue({commandLine}).value;
	const enableMultiProcessOnLinux = enableMultiprocessOnLinuxOption.getValue({
		commandLine,
	}).value;
	const gl = glOption.getValue({commandLine}).value;
	const numberOfGifLoops = numberOfGifLoopsOption.getValue({commandLine}).value;
	const encodingMaxRate = encodingMaxRateOption.getValue({commandLine}).value;
	const encodingBufferSize = encodingBufferSizeOption.getValue({
		commandLine,
	}).value;
	const repro = reproOption.getValue({commandLine}).value;
	const puppeteerTimeout = delayRenderTimeoutInMillisecondsOption.getValue({
		commandLine,
	}).value;
	const headless = headlessOption.getValue({commandLine}).value;
	const overwrite = overwriteOption.getValue({commandLine}, true).value;
	const binariesDirectory = binariesDirectoryOption.getValue({
		commandLine,
	}).value;

	const forSeamlessAacConcatenation =
		forSeamlessAacConcatenationOption.getValue({commandLine}).value;

	const separateAudioTo = separateAudioOption.getValue({commandLine}).value;
	const metadata = metadataOption.getValue({commandLine}).value;
	const publicPath = publicPathOption.getValue({commandLine}).value;
	const chromeMode = chromeModeOption.getValue({commandLine}).value;
	const darkMode = darkModeOption.getValue({commandLine}).value;
	const askAIEnabled = askAIOption.getValue({commandLine}).value;
	const keyboardShortcutsEnabled = keyboardShortcutsOption.getValue({
		commandLine,
	}).value;
	const rspack = rspackOption.getValue({commandLine}).value;
	const sampleRate = sampleRateOption.getValue({commandLine}).value;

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

	const audioCodec = audioCodecOption.getValue({commandLine}).value;
	const publicDir = publicDirOption.getValue({commandLine}).value;
	const hardwareAcceleration = hardwareAccelerationOption.getValue({
		commandLine,
	}).value;
	const audioLatencyHint = audioLatencyHintOption.getValue({commandLine}).value;
	const imageSequencePattern = imageSequencePatternOption.getValue({
		commandLine,
	}).value;
	const mediaCacheSizeInBytes = mediaCacheSizeInBytesOption.getValue({
		commandLine,
	}).value;
	const preferredEffectBackend = preferredEffectBackendOption.getValue({
		commandLine,
	}).value;
	const shouldCache = bundleCacheOption.getValue({commandLine}).value;
	await renderVideoFlow({
		commandLine,
		fullEntryPoint,
		remotionRoot,
		browserExecutable,
		indent: false,
		logLevel,
		browser: 'chrome',
		chromiumOptions,
		scale,
		shouldOutputImageSequence,
		publicDir,
		envVariables,
		serializedInputPropsWithCustomSchema:
			NoReactInternals.serializeJSONWithSpecialTypes({
				indent: undefined,
				staticBase: null,
				data: inputProps,
			}).serializedString,
		puppeteerTimeout,
		port: getRendererPortFromConfigFileAndCliFlag(commandLine),
		height,
		width,
		fps,
		durationInFrames,
		remainingArgs,
		compositionIdFromUi: null,
		entryPointReason,
		overwrite,
		quiet: quietFlagProvided(commandLine),
		concurrency,
		everyNthFrame,
		frameRange,
		selectedFrames,
		jpegQuality,
		onProgress: () => undefined,
		addCleanupCallback: (label, c) => {
			registerCleanupJob(label, c);
		},
		outputLocationFromUI: null,
		uiCodec: null,
		uiImageFormat: null,
		cancelSignal: null,
		crf,
		crfIsFromConfigFile: crfSetting.source === 'config',
		gopSize,
		ffmpegOverride,
		audioBitrate,
		muted,
		enforceAudioTrack,
		proResProfile: undefined,
		x264Preset,
		pixelFormat: null,
		videoBitrate,
		encodingMaxRate,
		encodingBufferSize,
		numberOfGifLoops,
		audioCodec,
		disallowParallelEncoding,
		disableSharedMemoryCapture,
		offthreadVideoCacheSizeInBytes,
		mediaCacheSizeInBytes,
		preferredEffectBackend,
		colorSpace,
		repro,
		binariesDirectory,
		forSeamlessAacConcatenation,
		separateAudioTo,
		publicPath,
		metadata,
		hardwareAcceleration,
		chromeMode,
		offthreadVideoThreads,
		audioLatencyHint,
		imageSequencePattern,
		askAIEnabled,
		keyboardShortcutsEnabled,
		rspack,
		sampleRate,
		shouldCache,
		bundlerOverride: null,
		rspackOverride: null,
		webpackOverride: null,
		licenseKey,
		isProduction: isProductionOption.getValue({commandLine}).value ?? false,
	});
};
