import type {
	ChromiumOptions,
	InternalRenderMediaOptions,
	LogLevel,
} from '@remotion/renderer';
import {RenderInternals} from '@remotion/renderer';
import {BrowserSafeApis} from '@remotion/renderer/client';
import {NoReactInternals} from 'remotion/no-react';
import {defaultBrowserDownloadProgress} from './browser-download-bar';
import {chalk} from './chalk';
import {registerCleanupJob} from './cleanup-before-quit';
import type {CommandLineFor} from './command-flags';
import {ConfigInternals} from './config';
import {getRendererPortFromConfigFileAndCliFlag} from './config/preview-server';
import {convertEntryPointToServeUrl} from './convert-entry-point-to-serve-url';
import {findEntryPoint} from './entry-point';
import {getCliOptions, getEveryNthFrame} from './get-cli-options';
import {getCrfForCodec} from './get-crf-for-codec';
import {getRenderDefaults} from './get-render-defaults';
import {Log} from './log';
import {makeProgressBar} from './make-progress-bar';
import {quietFlagProvided} from './parsed-cli';
import {createOverwriteableCliOutput} from './progress-bar';
import {bundleOnCliOrTakeServeUrl} from './setup-cache';
import {shouldUseNonOverlayingLogger} from './should-use-non-overlaying-logger';
import {showMultiCompositionsPicker} from './show-compositions-picker';
import {truthy} from './truthy';

const {
	audioBitrateOption,
	audioCodecOption,
	benchmarkConcurrenciesOption,
	x264Option,
	offthreadVideoCacheSizeInBytesOption,
	scaleOption,
	crfOption,
	gopSizeOption,
	jpegQualityOption,
	videoBitrateOption,
	enforceAudioOption,
	mutedOption,
	videoCodecOption,
	colorSpaceOption,
	disallowParallelEncodingOption,
	disableSharedMemoryCaptureOption,
	enableMultiprocessOnLinuxOption,
	glOption,
	numberOfGifLoopsOption,
	encodingMaxRateOption,
	encodingBufferSizeOption,
	delayRenderTimeoutInMillisecondsOption,
	headlessOption,
	overwriteOption,
	binariesDirectoryOption,
	forSeamlessAacConcatenationOption,
	publicPathOption,
	publicDirOption,
	metadataOption,
	hardwareAccelerationOption,
	chromeModeOption,
	offthreadVideoThreadsOption,
	mediaCacheSizeInBytesOption,
	preferredEffectBackendOption,
	darkModeOption,
	rspackOption,
	pixelFormatOption,
	browserExecutableOption,
	proResProfileOption,
	videoImageFormatOption,
	userAgentOption,
	disableWebSecurityOption,
	ignoreCertificateErrorsOption,
	concurrencyOption,
	overrideHeightOption,
	overrideWidthOption,
	overrideFpsOption,
	overrideDurationOption,
	bundleCacheOption,
	runsOption,
	sampleRateOption,
} = BrowserSafeApis.options;

const runBenchmark = async (
	runs: number,
	{
		selectedFrames,
		shouldOutputImageSequence,
		...options
	}: Omit<InternalRenderMediaOptions, 'onProgress'> & {
		selectedFrames: number[] | null;
		shouldOutputImageSequence: boolean;
	},
	onProgress?: (run: number, progress: number) => void,
) => {
	const timeTaken: number[] = [];
	for (let run = 0; run < runs; ++run) {
		const startTime = performance.now();
		if (shouldOutputImageSequence) {
			if (options.imageFormat === 'none') {
				throw new Error(
					'Cannot render an image sequence with --image-format=none.',
				);
			}

			let totalFrames = 0;
			await RenderInternals.internalRenderFrames({
				...options,
				webpackBundleOrServeUrl: options.serveUrl,
				frames: selectedFrames,
				imageFormat: options.imageFormat ?? 'png',
				jpegQuality:
					options.jpegQuality ?? RenderInternals.DEFAULT_JPEG_QUALITY,
				outputDir: null,
				onFrameBuffer: () => undefined,
				onFrame: null,
				onStart: ({frameCount}) => {
					totalFrames = frameCount;
				},
				onFrameUpdate: (rendered) => onProgress?.(run, rendered / totalFrames),
				outputFramesInSequence: false,
				parallelEncodingEnabled: false,
				remotionSharedMemory: null,
				imageSequencePattern: null,
			});
		} else {
			await RenderInternals.internalRenderMedia({
				...options,
				onProgress: ({progress}) => onProgress?.(run, progress),
			});
		}

		const endTime = performance.now();

		timeTaken.push(endTime - startTime);
	}

	return timeTaken;
};

const formatTime = (time: number) => {
	let ret = '';
	const hours = Math.floor(time / (60 * 60 * 1000));
	if (hours) {
		ret = `${hours}h`;
	}

	time %= 60 * 60 * 1000;
	const minutes = Math.floor(time / (60 * 1000));

	if (minutes) {
		ret = `${ret}${minutes}m`;
	}

	time %= 60 * 1000;
	const seconds = (time / 1000).toFixed(5);

	if (seconds) {
		ret = `${ret}${seconds}s`;
	}

	return ret;
};

const avg = (time: number[]) =>
	time.reduce((prev, curr) => prev + curr) / time.length;

const stdDev = (time: number[]) => {
	const mean = avg(time);
	return Math.sqrt(
		time.map((x) => (x - mean) ** 2).reduce((a, b) => a + b) / time.length,
	);
};

const getResults = (results: number[], runs: number) => {
	const mean = avg(results);
	const dev = stdDev(results);
	const max = Math.max(...results);
	const min = Math.min(...results);

	return `    Time (${chalk.green('mean')} ± ${chalk.green(
		'σ',
	)}):         ${chalk.green(formatTime(mean))} ± ${chalk.green(
		formatTime(dev),
	)}\n    Range (${chalk.blue('min')} ... ${chalk.red(
		'max',
	)}):     ${chalk.blue(formatTime(min))} ... ${chalk.red(
		formatTime(max),
	)} \t ${chalk.gray(`${runs} runs`)}
	`;
};

type BenchmarkProgressBarOptions = {
	totalRuns: number;
	run: number;
	progress: number;
	doneIn: string | null;
};

const makeBenchmarkProgressBar = ({
	totalRuns,
	run,
	progress,
	doneIn,
}: BenchmarkProgressBarOptions) => {
	const totalProgress = (run + progress) / totalRuns;

	return [
		`Rendering (${run + 1} out of ${totalRuns} runs)`,
		makeProgressBar(totalProgress, false),
		doneIn === null
			? `${(totalProgress * 100).toFixed(2)}% `
			: chalk.gray(doneIn),
	].join(' ');
};

export const benchmarkCommand = async (
	remotionRoot: string,
	args: string[],
	logLevel: LogLevel,
	commandLine: CommandLineFor<'benchmark'>,
) => {
	const runs = runsOption.getValue({commandLine}).value;

	const {file, reason, remainingArgs} = findEntryPoint({
		args,
		remotionRoot,
		logLevel,
		allowDirectory: true,
		firstArgCanBeCompositionId: true,
	});

	if (!file) {
		Log.error({indent: false, logLevel}, 'No entry file passed.');
		Log.info(
			{indent: false, logLevel},
			'Pass an additional argument specifying the entry file',
		);
		Log.info({indent: false, logLevel});
		Log.info({indent: false, logLevel}, `$ remotion benchmark <entry file>`);
		process.exit(1);
	}

	const fullEntryPoint = convertEntryPointToServeUrl(file);

	const {
		inputProps,
		envVariables,
		frameRange: defaultFrameRange,
		selectedFrames,
		shouldOutputImageSequence,
		ffmpegOverride,
	} = getCliOptions({isStill: false, logLevel, indent: false}, commandLine);

	const height = overrideHeightOption.getValue({
		commandLine,
	}).value;
	const width = overrideWidthOption.getValue({
		commandLine,
	}).value;
	const fps = overrideFpsOption.getValue({commandLine}).value;
	const durationInFrames = overrideDurationOption.getValue({
		commandLine,
	}).value;

	const browserExecutable = browserExecutableOption.getValue({
		commandLine,
	}).value;
	const everyNthFrame = getEveryNthFrame(commandLine, selectedFrames);
	const userAgent = userAgentOption.getValue({commandLine}).value;
	const disableWebSecurity = disableWebSecurityOption.getValue({
		commandLine,
	}).value;
	const ignoreCertificateErrors = ignoreCertificateErrorsOption.getValue({
		commandLine,
	}).value;

	Log.verbose(
		{indent: false, logLevel},
		'Entry point:',
		fullEntryPoint,
		'reason:',
		reason,
	);

	const scale = scaleOption.getValue({commandLine}).value;
	const enableMultiProcessOnLinux = enableMultiprocessOnLinuxOption.getValue({
		commandLine,
	}).value;
	const gl = glOption.getValue({commandLine}).value;
	const headless = headlessOption.getValue({commandLine}).value;
	const publicPath = publicPathOption.getValue({commandLine}).value;
	const publicDir = publicDirOption.getValue({commandLine}).value;
	const chromeMode = chromeModeOption.getValue({commandLine}).value;
	const darkMode = darkModeOption.getValue({commandLine}).value;
	const rspack = rspackOption.getValue({commandLine}).value;
	const shouldCache = bundleCacheOption.getValue({
		commandLine,
	}).value;

	const chromiumOptions: Required<ChromiumOptions> = {
		flags: BrowserSafeApis.options.chromiumFlagsOption.getValue({
			commandLine,
		}).value,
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

	const quiet = quietFlagProvided(commandLine);
	const port = getRendererPortFromConfigFileAndCliFlag(commandLine);
	const onBrowserDownload = defaultBrowserDownloadProgress({
		indent: false,
		logLevel,
		quiet,
		onProgress: () => undefined,
	});

	const indent = false;

	await RenderInternals.internalEnsureBrowser({
		browserExecutable,
		indent,
		logLevel,
		onBrowserDownload,
		chromeMode,
		preferRequestedVersion: false,
	});

	const browserInstance = RenderInternals.internalOpenBrowser({
		browser: 'chrome',
		browserExecutable,
		chromiumOptions,
		forceDeviceScaleFactor: scale,
		indent,
		viewport: null,
		logLevel,
		onBrowserDownload,
		chromeMode,
	});

	const {urlOrBundle: bundleLocation, cleanup: cleanupBundle} =
		await bundleOnCliOrTakeServeUrl({
			getRenderDefaults: () =>
				getRenderDefaults(logLevel, commandLine, 'video'),
			fullPath: fullEntryPoint,
			publicDir,
			remotionRoot,
			onProgress: () => undefined,
			indentOutput: false,
			logLevel,
			onDirectoryCreated: (dir) => {
				registerCleanupJob(`Delete ${dir}`, () =>
					RenderInternals.deleteDirectory(dir),
				);
			},
			quietProgress: false,
			quietFlag: quiet,
			outDir: null,
			// Not needed for benchmark
			gitSource: null,
			bufferStateDelayInMilliseconds: null,
			maxTimelineTracks: null,
			publicPath,
			rspack,
			shouldCache,
			bundlerOverride: null,
			rspackOverride: null,
			webpackOverride: null,
		});

	registerCleanupJob(`Deleting bundle`, () => cleanupBundle());

	const puppeteerInstance = await browserInstance;

	const serializedInputPropsWithCustomSchema =
		NoReactInternals.serializeJSONWithSpecialTypes({
			data: inputProps ?? {},
			indent: undefined,
			staticBase: null,
		}).serializedString;

	const comps = await RenderInternals.internalGetCompositions({
		serveUrlOrWebpackUrl: bundleLocation,
		serializedInputPropsWithCustomSchema,
		envVariables,
		chromiumOptions,
		timeoutInMilliseconds: delayRenderTimeoutInMillisecondsOption.getValue({
			commandLine,
		}).value,
		port,
		puppeteerInstance,
		browserExecutable,
		indent: false,
		onBrowserLog: null,
		//  Intentionally disabling server to not cache results
		server: undefined,
		logLevel,
		offthreadVideoCacheSizeInBytes:
			offthreadVideoCacheSizeInBytesOption.getValue({
				commandLine,
			}).value,
		offthreadVideoThreads: offthreadVideoThreadsOption.getValue({
			commandLine,
		}).value,
		binariesDirectory: binariesDirectoryOption.getValue({
			commandLine,
		}).value,
		onBrowserDownload,
		chromeMode,
		mediaCacheSizeInBytes: mediaCacheSizeInBytesOption.getValue({
			commandLine,
		}).value,
		preferredEffectBackend: preferredEffectBackendOption.getValue({
			commandLine,
		}).value,
		onLog: RenderInternals.defaultOnLog,
	});

	const ids = (
		remainingArgs[0]
			? String(remainingArgs[0])
					.split(',')
					.map((c) => c.trim())
					.filter(truthy)
			: await showMultiCompositionsPicker(comps, logLevel)
	) as string[];

	const compositions = ids.map((compId) => {
		const composition = comps.find((c) => c.id === compId);

		if (!composition) {
			throw new Error(`No composition with the ID "${compId}" found.`);
		}

		return composition;
	});

	if (compositions.length === 0) {
		Log.error(
			{indent: false, logLevel},
			'No composition IDs passed. Add another argument to the command specifying at least 1 composition ID.',
		);
	}

	const benchmark: Record<string, Record<string, number[]>> = {};

	let count = 1;

	const x264Preset = x264Option.getValue({commandLine}).value;
	const audioCodec = audioCodecOption.getValue({commandLine}).value;
	const audioBitrate = audioBitrateOption.getValue({
		commandLine,
	}).value;
	const crfSetting = crfOption.getValue({commandLine});
	const gopSize = gopSizeOption.getValue({commandLine}).value;
	const proResBitsPerMacroblock =
		BrowserSafeApis.options.proResBitsPerMacroblockOption.getValue({
			commandLine,
		}).value;
	const jpegQuality = jpegQualityOption.getValue({
		commandLine,
	}).value;
	const videoBitrate = videoBitrateOption.getValue({
		commandLine,
	}).value;
	const enforceAudioTrack = enforceAudioOption.getValue({
		commandLine,
	}).value;
	const muted = mutedOption.getValue({commandLine}).value;
	const disableSharedMemoryCapture = disableSharedMemoryCaptureOption.getValue({
		commandLine,
	}).value;
	const disallowParallelEncoding = disallowParallelEncodingOption.getValue({
		commandLine,
	}).value;
	const numberOfGifLoops = numberOfGifLoopsOption.getValue({
		commandLine,
	}).value;
	const encodingMaxRate = encodingMaxRateOption.getValue({
		commandLine,
	}).value;
	const encodingBufferSize = encodingBufferSizeOption.getValue({
		commandLine,
	}).value;
	const delayRenderInMilliseconds =
		delayRenderTimeoutInMillisecondsOption.getValue({
			commandLine,
		}).value;
	const overwrite = overwriteOption.getValue(
		{
			commandLine,
		},
		true,
	).value;
	const metadata = metadataOption.getValue({commandLine}).value;
	const sampleRate = sampleRateOption.getValue({commandLine}).value;

	const concurrency = concurrencyOption.getValue({commandLine}).value;
	const concurrencies = benchmarkConcurrenciesOption.getValue({
		commandLine,
	}).value;
	const concurrencyValues = concurrencies
		? String(concurrencies)
				.split(',')
				.map((c) => parseInt(c.trim(), 10))
		: [RenderInternals.resolveConcurrency(concurrency)];

	for (const composition of compositions) {
		const {value: videoCodec, source: codecReason} = videoCodecOption.getValue(
			{
				commandLine,
			},
			{
				downloadName: null,
				outName: null,
				configFile: ConfigInternals.getOutputCodecOrUndefined() ?? null,
				uiCodec: null,
				compositionCodec: composition.defaultCodec ?? null,
			},
		);
		const crf = getCrfForCodec({
			crf: crfSetting.value,
			crfIsFromConfigFile: crfSetting.source === 'config',
			codec: videoCodec,
			indent: false,
			logLevel,
		});
		const renderMode = shouldOutputImageSequence
			? 'image sequence'
			: `codec=${videoCodec} (${codecReason})`;

		benchmark[composition.id] = {};
		for (const con of concurrencyValues) {
			const benchmarkProgress = createOverwriteableCliOutput({
				quiet,
				cancelSignal: null,
				updatesDontOverwrite: shouldUseNonOverlayingLogger({logLevel}),
				indent: false,
				logLevel,
			});
			Log.info({indent: false, logLevel});
			Log.info(
				{indent: false, logLevel},
				`${chalk.bold(`Benchmark #${count++}:`)} ${chalk.gray(
					`composition=${composition.id} concurrency=${con} ${renderMode}`,
				)}`,
			);

			const timeTaken = await runBenchmark(
				runs,
				{
					outputLocation: null,
					composition: {
						...composition,
						width: width ?? composition.width,
						height: height ?? composition.height,
						fps: fps ?? composition.fps,
						durationInFrames: durationInFrames ?? composition.durationInFrames,
					},
					crf,
					gopSize,
					proResBitsPerMacroblock,
					envVariables,
					frameRange: defaultFrameRange,
					selectedFrames,
					shouldOutputImageSequence,
					imageFormat: videoImageFormatOption.getValue(
						{commandLine},
						{
							codec: shouldOutputImageSequence ? undefined : videoCodec,
							uiVideoImageFormat: null,
							compositionDefaultVideoImageFormat:
								composition.defaultVideoImageFormat,
						},
					).value,
					serializedInputPropsWithCustomSchema,
					overwrite,
					pixelFormat: pixelFormatOption.getValue(
						{commandLine},
						{
							uiPixelFormat: null,
							compositionDefaultPixelFormat: composition.defaultPixelFormat,
						},
					).value,
					proResProfile: proResProfileOption.getValue(
						{commandLine},
						{
							uiProResProfile: undefined,
							compositionDefaultProResProfile: composition.defaultProResProfile,
						},
					).value,
					x264Preset,
					jpegQuality,
					chromiumOptions,
					timeoutInMilliseconds: delayRenderInMilliseconds,
					scale,
					port,
					numberOfGifLoops,
					everyNthFrame,
					logLevel,
					muted,
					sampleRate,
					enforceAudioTrack,
					browserExecutable,
					ffmpegOverride,
					serveUrl: bundleLocation,
					codec: videoCodec,
					audioBitrate,
					videoBitrate,
					encodingMaxRate,
					encodingBufferSize,
					puppeteerInstance,
					concurrency: con,
					audioCodec,
					cancelSignal: undefined,
					disallowParallelEncoding,
					disableSharedMemoryCapture,
					indent: false,
					onBrowserLog: null,
					onCtrlCExit: () => undefined,
					onDownload: () => undefined,
					onStart: () => undefined,
					preferLossless: false,
					server: undefined,
					serializedResolvedPropsWithCustomSchema:
						NoReactInternals.serializeJSONWithSpecialTypes({
							data: composition.props,
							indent: undefined,
							staticBase: null,
						}).serializedString,
					offthreadVideoThreads: offthreadVideoThreadsOption.getValue({
						commandLine,
					}).value,
					offthreadVideoCacheSizeInBytes:
						offthreadVideoCacheSizeInBytesOption.getValue({
							commandLine,
						}).value,
					colorSpace: colorSpaceOption.getValue({
						commandLine,
					}).value,
					repro: false,
					binariesDirectory: binariesDirectoryOption.getValue({
						commandLine,
					}).value,
					separateAudioTo: null,
					forSeamlessAacConcatenation:
						forSeamlessAacConcatenationOption.getValue({
							commandLine,
						}).value,
					compositionStart: 0,
					onBrowserDownload,
					onArtifact: () => undefined,
					collectCaptions: false,
					metadata,
					hardwareAcceleration: hardwareAccelerationOption.getValue({
						commandLine,
					}).value,
					chromeMode,
					mediaCacheSizeInBytes: mediaCacheSizeInBytesOption.getValue({
						commandLine,
					}).value,
					preferredEffectBackend: preferredEffectBackendOption.getValue({
						commandLine,
					}).value,
					onLog: RenderInternals.defaultOnLog,
					licenseKey: null,
					isProduction: null,
				},
				(run, progress) => {
					benchmarkProgress.update(
						makeBenchmarkProgressBar({
							totalRuns: runs,
							run,
							doneIn: null,
							progress,
						}),
						false,
					);
				},
			);

			benchmarkProgress.update('', false);
			benchmarkProgress.update(getResults(timeTaken, runs), false);

			(benchmark[composition.id] as Record<string, number[]>)[`${con}`] =
				timeTaken;
		}
	}

	Log.info({indent: false, logLevel});
};
