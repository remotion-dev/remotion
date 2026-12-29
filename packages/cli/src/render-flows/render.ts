import fs, {existsSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {inspect} from 'node:util';
import type {
	BundlerOverrideFn,
	RspackOverrideFn,
	WebpackOverrideFn,
} from '@remotion/bundler';
import {LicensingInternals} from '@remotion/licensing';
import type {
	AudioCodec,
	Browser,
	BrowserExecutable,
	CancelSignal,
	CaptionTrack,
	ChromeMode,
	ChromiumOptions,
	Codec,
	ColorSpace,
	Crf,
	FfmpegOverrideFn,
	FrameRange,
	LogLevel,
	NumberOfGifLoops,
	OnLog,
	PixelFormat,
	RenderMediaOnDownload,
	VideoImageFormat,
	X264Preset,
} from '@remotion/renderer';
import {RenderInternals} from '@remotion/renderer';
import type {HardwareAccelerationOption} from '@remotion/renderer/client';
import {BrowserSafeApis} from '@remotion/renderer/client';
import type {
	AggregateRenderProgress,
	BundlingState,
	CopyingState,
	DownloadProgress,
	JobProgressCallback,
	RenderingProgressInput,
	StitchingProgressInput,
} from '@remotion/studio-server';
import {
	formatBytes,
	type ArtifactProgress,
	type BrowserDownloadState,
} from '@remotion/studio-shared';
import type {PreferredEffectBackend} from 'remotion';
import type {_InternalTypes} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {defaultBrowserDownloadProgress} from '../browser-download-bar';
import {chalk} from '../chalk';
import type {CommandLineFor} from '../command-flags';
import {ConfigInternals} from '../config';
import {getAndValidateAbsoluteOutputFile} from '../get-cli-options';
import {getCompositionWithDimensionOverride} from '../get-composition-with-dimension-override';
import {getCrfForCodec} from '../get-crf-for-codec';
import {getOutputFilename} from '../get-filename';
import {getRenderDefaults} from '../get-render-defaults';
import {makeHyperlink} from '../hyperlinks/make-link';
import {Log} from '../log';
import {makeOnDownload} from '../make-on-download';
import {handleOnArtifact} from '../on-artifact';
import {quietFlagProvided} from '../parsed-cli';
import {
	LABEL_WIDTH,
	createOverwriteableCliOutput,
	makeRenderingAndStitchingProgress,
	printFact,
} from '../progress-bar';
import {bundleOnCliOrTakeServeUrl} from '../setup-cache';
import {shouldUseNonOverlayingLogger} from '../should-use-non-overlaying-logger';
import {truthy} from '../truthy';
import {getUserPassedOutputLocation} from '../user-passed-output-location';
import {addLogToAggregateProgress} from './add-log-to-aggregate-progress';

export const renderVideoFlow = async ({
	commandLine,
	remotionRoot,
	fullEntryPoint,
	indent,
	logLevel,
	browserExecutable,
	browser,
	chromiumOptions,
	scale,
	shouldOutputImageSequence,
	publicDir,
	envVariables,
	puppeteerTimeout,
	port,
	height,
	width,
	fps,
	durationInFrames,
	remainingArgs,
	compositionIdFromUi,
	entryPointReason,
	overwrite,
	quiet,
	concurrency,
	frameRange,
	selectedFrames,
	everyNthFrame,
	outputLocationFromUI,
	jpegQuality,
	onProgress,
	addCleanupCallback,
	cancelSignal,
	crf,
	crfIsFromConfigFile,
	gopSize,
	uiCodec,
	uiImageFormat,
	ffmpegOverride,
	audioBitrate,
	muted,
	enforceAudioTrack,
	proResProfile,
	x264Preset,
	pixelFormat,
	videoBitrate,
	encodingMaxRate,
	encodingBufferSize,
	numberOfGifLoops,
	audioCodec,
	serializedInputPropsWithCustomSchema,
	disallowParallelEncoding,
	disableSharedMemoryCapture,
	offthreadVideoCacheSizeInBytes,
	offthreadVideoThreads,
	colorSpace,
	repro,
	binariesDirectory,
	forSeamlessAacConcatenation,
	separateAudioTo,
	publicPath,
	metadata,
	hardwareAcceleration,
	chromeMode,
	imageSequencePattern,
	mediaCacheSizeInBytes,
	preferredEffectBackend,
	rspack,
	shouldCache,
	sampleRate,
	bundlerOverride,
	rspackOverride,
	webpackOverride,
	licenseKey,
	isProduction,
}: {
	commandLine: CommandLineFor<'render'>;
	remotionRoot: string;
	fullEntryPoint: string;
	entryPointReason: string;
	browserExecutable: BrowserExecutable;
	chromiumOptions: ChromiumOptions;
	logLevel: LogLevel;
	browser: Browser;
	scale: number;
	indent: boolean;
	shouldOutputImageSequence: boolean;
	publicDir: string | null;
	serializedInputPropsWithCustomSchema: string;
	envVariables: Record<string, string>;
	puppeteerTimeout: number;
	port: number | null;
	height: number | null;
	width: number | null;
	fps: number | null;
	durationInFrames: number | null;
	remainingArgs: (string | number)[];
	compositionIdFromUi: string | null;
	outputLocationFromUI: string | null;
	overwrite: boolean;
	quiet: boolean;
	concurrency: number | string | null;
	frameRange: FrameRange | null;
	selectedFrames: number[] | null;
	everyNthFrame: number;
	jpegQuality: number | undefined;
	onProgress: JobProgressCallback;
	addCleanupCallback: (label: string, cb: () => void) => void;
	crf: Crf | null;
	crfIsFromConfigFile: boolean;
	gopSize: number | null;
	cancelSignal: CancelSignal | null;
	uiCodec: Codec | null;
	uiImageFormat: VideoImageFormat | null;
	ffmpegOverride: FfmpegOverrideFn;
	audioBitrate: string | null;
	videoBitrate: string | null;
	encodingMaxRate: string | null;
	encodingBufferSize: string | null;
	muted: boolean;
	enforceAudioTrack: boolean;
	proResProfile: _InternalTypes['ProResProfile'] | undefined;
	x264Preset: X264Preset | null;
	pixelFormat: PixelFormat | null;
	numberOfGifLoops: NumberOfGifLoops;
	audioCodec: AudioCodec | null;
	disallowParallelEncoding: boolean;
	disableSharedMemoryCapture: boolean;
	offthreadVideoCacheSizeInBytes: number | null;
	offthreadVideoThreads: number | null;
	colorSpace: ColorSpace | null;
	repro: boolean;
	binariesDirectory: string | null;
	forSeamlessAacConcatenation: boolean;
	separateAudioTo: string | null;
	publicPath: string | null;
	metadata: Record<string, string> | null;
	hardwareAcceleration: HardwareAccelerationOption;
	chromeMode: ChromeMode;
	imageSequencePattern: string | null;
	mediaCacheSizeInBytes: number | null;
	preferredEffectBackend: PreferredEffectBackend;
	rspack: boolean;
	shouldCache: boolean;
	sampleRate: number;
	bundlerOverride: BundlerOverrideFn | null;
	rspackOverride: RspackOverrideFn | null;
	webpackOverride: WebpackOverrideFn | null;
	licenseKey: string | null;
	isProduction: boolean | null;
}) => {
	RenderInternals.validateConcurrency({
		value: concurrency,
		setting: 'concurrency',
		checkIfValidForCurrentMachine: true,
	});

	const captionsTo = BrowserSafeApis.options.captionsToOption.getValue({
		commandLine,
	}).value;
	if (captionsTo !== null && !captionsTo.toLowerCase().endsWith('.json')) {
		throw new Error('--captions-to expects a .json file path.');
	}

	const absoluteCaptionsTo =
		captionsTo === null
			? null
			: getAndValidateAbsoluteOutputFile(captionsTo, overwrite, logLevel);
	const existingCaptionsFile =
		absoluteCaptionsTo === null
			? undefined
			: fs.lstatSync(absoluteCaptionsTo, {throwIfNoEntry: false});
	if (existingCaptionsFile && !existingCaptionsFile.isFile()) {
		throw new Error(
			`--captions-to must point to a file: ${absoluteCaptionsTo}`,
		);
	}

	let bundlingProgress: BundlingState | null = null;
	let renderingProgress: RenderingProgressInput | null = null;
	let stitchingProgress: StitchingProgressInput | null = null;
	let browserState: BrowserDownloadState = {
		progress: 0,
		doneIn: 0,
		alreadyAvailable: true,
	};
	let copyingState: CopyingState = {
		bytes: 0,
		doneIn: null,
	};
	const logsProgress: AggregateRenderProgress['logs'] = [];

	let artifactState: ArtifactProgress = {received: []};

	const isVerbose = RenderInternals.isEqualOrBelowLogLevel(logLevel, 'verbose');

	printFact('verbose')({
		indent,
		logLevel,
		left: 'Entry point',
		right: [fullEntryPoint, isVerbose ? `(${entryPointReason})` : null]
			.filter(truthy)
			.join(' '),
		color: 'gray',
	});
	const downloads: DownloadProgress[] = [];
	const onBrowserDownload = defaultBrowserDownloadProgress({
		indent,
		onProgress: updateBrowserProgress,
		logLevel,
		quiet: quietFlagProvided(commandLine),
	});
	try {
		await RenderInternals.internalEnsureBrowser({
			browserExecutable,
			indent,
			logLevel,
			onBrowserDownload,
			chromeMode,
			preferRequestedVersion: false,
		});
	} catch (err) {
		updateBrowserProgress({
			progress: browserState.progress,
			doneIn: null,
			alreadyAvailable: false,
			error: true,
		});
		throw err;
	}

	const browserInstance = RenderInternals.internalOpenBrowser({
		browser,
		browserExecutable,
		chromiumOptions,
		forceDeviceScaleFactor: scale,
		indent,
		viewport: null,
		logLevel,
		onBrowserDownload,
		chromeMode,
	});

	let isUsingParallelEncoding = false;

	const updatesDontOverwrite = shouldUseNonOverlayingLogger({logLevel});
	const renderProgress = createOverwriteableCliOutput({
		quiet,
		cancelSignal,
		updatesDontOverwrite,
		indent,
		logLevel,
	});

	function updateBrowserProgress(progress: BrowserDownloadState) {
		browserState = progress;
		const aggregateRenderProgress: AggregateRenderProgress = {
			browser: browserState,
			rendering: renderingProgress,
			stitching: shouldOutputImageSequence ? null : stitchingProgress,
			downloads,
			bundling: bundlingProgress,
			copyingState,
			artifactState,
			logs: logsProgress,
		};

		onProgress({
			message: progress.error
				? `Failed to download ${chromeMode === 'chrome-for-testing' ? 'Chrome for Testing' : 'Headless Shell'}`
				: `Downloading ${chromeMode === 'chrome-for-testing' ? 'Chrome for Testing' : 'Headless Shell'} ${Math.round(progress.progress * 100)}%`,
			value: 0,
			...aggregateRenderProgress,
		});
	}

	const updateRenderProgress = ({
		newline,
		printToConsole,
	}: {
		newline: boolean;
		printToConsole: boolean;
	}) => {
		const aggregateRenderProgress: AggregateRenderProgress = {
			rendering: renderingProgress,
			stitching: shouldOutputImageSequence ? null : stitchingProgress,
			downloads,
			browser: browserState,
			bundling: bundlingProgress,
			copyingState,
			artifactState,
			logs: logsProgress,
		};

		const {output, message, progress} = makeRenderingAndStitchingProgress({
			prog: aggregateRenderProgress,
			isUsingParallelEncoding,
		});
		onProgress({message, value: progress, ...aggregateRenderProgress});

		if (printToConsole) {
			renderProgress.update(updatesDontOverwrite ? message : output, newline);
		}
	};

	const {urlOrBundle, cleanup: cleanupBundle} = await bundleOnCliOrTakeServeUrl(
		{
			getRenderDefaults: () =>
				getRenderDefaults(logLevel, commandLine, 'video'),
			fullPath: fullEntryPoint,
			remotionRoot,
			publicDir,
			onProgress: ({bundling, copying}) => {
				bundlingProgress = bundling;
				copyingState = copying;
				updateRenderProgress({newline: false, printToConsole: true});
			},
			indentOutput: indent,
			logLevel,
			onDirectoryCreated: (dir) => {
				addCleanupCallback(`Delete ${dir}`, () =>
					RenderInternals.deleteDirectory(dir),
				);
			},
			quietProgress: updatesDontOverwrite,
			quietFlag: quietFlagProvided(commandLine),
			outDir: null,
			// Not needed for render
			gitSource: null,
			bufferStateDelayInMilliseconds: null,
			maxTimelineTracks: null,
			publicPath,
			rspack,
			shouldCache,
			bundlerOverride,
			rspackOverride,
			webpackOverride,
		},
	);

	addCleanupCallback(`Cleanup bundle`, () => cleanupBundle());

	const onDownload: RenderMediaOnDownload = makeOnDownload({
		downloads,
		indent,
		logLevel,
		updateRenderProgress,
		updatesDontOverwrite,
		isUsingParallelEncoding,
	});

	const puppeteerInstance = await browserInstance;
	addCleanupCallback(`Closing browser instance`, () =>
		puppeteerInstance.close({silent: false}),
	);

	const resolvedConcurrency = RenderInternals.resolveConcurrency(concurrency);
	const server = await RenderInternals.prepareServer({
		offthreadVideoThreads:
			offthreadVideoThreads ??
			RenderInternals.DEFAULT_RENDER_FRAMES_OFFTHREAD_VIDEO_THREADS,
		indent,
		port,
		remotionRoot,
		logLevel,
		webpackConfigOrServeUrl: urlOrBundle,
		offthreadVideoCacheSizeInBytes,
		binariesDirectory,
		forceIPv4: false,
		sampleRate,
	});

	addCleanupCallback(`Close server`, () => server.closeServer(false));

	const {compositionId, config, reason, argsAfterComposition} =
		await getCompositionWithDimensionOverride({
			height,
			width,
			fps,
			durationInFrames,
			args: remainingArgs,
			compositionIdFromUi,
			browserExecutable,
			chromiumOptions,
			envVariables,
			indent,
			serializedInputPropsWithCustomSchema,
			port,
			puppeteerInstance,
			serveUrlOrWebpackUrl: urlOrBundle,
			timeoutInMilliseconds: puppeteerTimeout,
			logLevel,
			server,
			offthreadVideoCacheSizeInBytes,
			offthreadVideoThreads,
			binariesDirectory,
			onBrowserDownload,
			chromeMode,
			mediaCacheSizeInBytes,
			preferredEffectBackend,
		});

	const {onArtifact} = handleOnArtifact({
		artifactState,
		onProgress: (progress) => {
			artifactState = progress;
			updateRenderProgress({
				newline: false,
				printToConsole: !updatesDontOverwrite,
			});
		},
		compositionId,
	});

	const outputLocation = BrowserSafeApis.options.outputOption.getValue({
		commandLine,
	});
	const {value: codec, source: codecReason} =
		BrowserSafeApis.options.videoCodecOption.getValue(
			{commandLine},
			{
				configFile: ConfigInternals.getOutputCodecOrUndefined() ?? null,
				downloadName: null,
				outName: getUserPassedOutputLocation(
					argsAfterComposition,
					outputLocationFromUI,
					outputLocation.value,
				),
				uiCodec,
				compositionCodec: config.defaultCodec,
			},
		);

	const resolvedSampleRate = BrowserSafeApis.options.sampleRateOption.getValue(
		{commandLine},
		config.defaultSampleRate,
	).value;

	RenderInternals.validateEvenDimensionsWithCodec({
		width: config.width,
		height: config.height,
		codec,
		scale,
		wantsImageSequence: shouldOutputImageSequence,
		indent,
		logLevel,
	});

	const relativeOutputLocation = getOutputFilename({
		output: outputLocation,
		imageSequence: shouldOutputImageSequence,
		compositionName: compositionId,
		compositionDefaultOutName: config.defaultOutName,
		defaultExtension: RenderInternals.getFileExtensionFromCodec(
			codec,
			audioCodec,
		),
		args: argsAfterComposition,
		indent,
		fromUi: outputLocationFromUI,
		logLevel,
	});

	printFact('info')({
		indent,
		logLevel,
		left: 'Composition',
		right: [compositionId, isVerbose ? `(${reason})` : null]
			.filter(truthy)
			.join(' '),
		color: 'gray',
		link: 'https://www.remotion.dev/docs/terminology/composition',
	});
	printFact('info')({
		indent,
		logLevel,
		left: 'Codec',
		link: 'https://www.remotion.dev/docs/encoding',
		right: [codec, isVerbose ? `(${codecReason})` : null]
			.filter(truthy)
			.join(' '),
		color: 'gray',
	});
	printFact('info')({
		indent,
		logLevel,
		left: 'Output',
		right: relativeOutputLocation,
		color: 'gray',
	});
	printFact('info')({
		indent,
		logLevel,
		left: 'Concurrency',
		link: 'https://www.remotion.dev/docs/terminology/concurrency',
		right: `${resolvedConcurrency}x`,
		color: 'gray',
	});

	const absoluteOutputFile = getAndValidateAbsoluteOutputFile(
		relativeOutputLocation,
		overwrite,
		logLevel,
	);

	const absoluteSeparateAudioTo =
		separateAudioTo === null ? null : path.resolve(separateAudioTo);
	if (
		absoluteCaptionsTo !== null &&
		(absoluteCaptionsTo === absoluteOutputFile ||
			absoluteCaptionsTo === absoluteSeparateAudioTo)
	) {
		throw new Error(
			'--captions-to must be different from the other render outputs.',
		);
	}

	const exists = existsSync(absoluteOutputFile);
	const audioExists = absoluteSeparateAudioTo
		? existsSync(absoluteSeparateAudioTo)
		: false;

	const totalFrames: number[] = selectedFrames
		? RenderInternals.validateSelectedFrames({
				frames: selectedFrames,
				durationInFrames: config.durationInFrames,
			})
		: RenderInternals.getFramesToRender(
				RenderInternals.getRealFrameRanges(config.durationInFrames, frameRange),
				everyNthFrame,
			);

	renderingProgress = {
		frames: 0,
		totalFrames: totalFrames.length,
		doneIn: null,
		timeRemainingInMilliseconds: null,
	};

	const imageFormat = BrowserSafeApis.options.videoImageFormatOption.getValue(
		{commandLine},
		{
			codec: shouldOutputImageSequence ? undefined : codec,
			uiVideoImageFormat: uiImageFormat,
			compositionDefaultVideoImageFormat: config.defaultVideoImageFormat,
		},
	).value;
	if (imageFormat === null) {
		throw new Error('Expected image format to be resolved');
	}

	const onLog: OnLog = ({logLevel: logLogLevel, previewString, tag}) => {
		addLogToAggregateProgress({
			logs: logsProgress,
			logLogLevel,
			previewString,
			tag,
			logLevel,
		});

		if (!updatesDontOverwrite) {
			updateRenderProgress({
				newline: false,
				printToConsole: !updatesDontOverwrite,
			});
		} else {
			Log[logLogLevel](
				{
					indent,
					logLevel,
					tag,
				},
				previewString,
			);
		}
	};

	const writeCaptions = ({captions}: CaptionTrack) => {
		if (captionsTo === null || absoluteCaptionsTo === null) {
			return;
		}

		fs.mkdirSync(path.dirname(absoluteCaptionsTo), {recursive: true});
		const json = `${JSON.stringify(captions, null, 2)}\n`;
		fs.writeFileSync(absoluteCaptionsTo, json, {
			flag: overwrite ? 'w' : 'wx',
		});
		if (captions.length === 0) {
			Log.warn(
				{indent, logLevel},
				'No captions were collected. Wrote an empty array.',
			);
		}

		const link = makeHyperlink({
			url: pathToFileURL(absoluteCaptionsTo).href,
			text: captionsTo,
			fallback: captionsTo,
		});
		Log.info(
			{indent, logLevel},
			chalk.blue(
				`${(existingCaptionsFile ? '○' : '+').padEnd(LABEL_WIDTH)} ${link}`,
			),
			chalk.gray(
				`${captions.length} ${captions.length === 1 ? 'caption' : 'captions'}`,
			),
		);
	};

	if (shouldOutputImageSequence) {
		fs.mkdirSync(absoluteOutputFile, {
			recursive: true,
		});
		if (imageFormat === 'none') {
			throw new Error(
				`Cannot render an image sequence with a codec that renders no images. codec = ${codec}, imageFormat = ${imageFormat}`,
			);
		}

		const outputDir = shouldOutputImageSequence
			? absoluteOutputFile
			: await fs.promises.mkdtemp(
					path.join(os.tmpdir(), 'react-motion-render'),
				);

		Log.verbose({indent, logLevel}, 'Output dir', outputDir);

		const {captionTrack} = await RenderInternals.internalRenderFrames({
			imageFormat,
			serializedInputPropsWithCustomSchema,
			onFrameUpdate: (rendered) => {
				(renderingProgress as RenderingProgressInput).frames = rendered;
				updateRenderProgress({newline: false, printToConsole: true});
			},
			onStart: ({parallelEncoding}) => {
				isUsingParallelEncoding = parallelEncoding;
			},
			onDownload,
			cancelSignal: cancelSignal ?? undefined,
			outputDir,
			webpackBundleOrServeUrl: urlOrBundle,
			everyNthFrame,
			envVariables,
			frameRange,
			frames: selectedFrames,
			outputFramesInSequence: false,
			concurrency: resolvedConcurrency,
			puppeteerInstance,
			jpegQuality: jpegQuality ?? RenderInternals.DEFAULT_JPEG_QUALITY,
			timeoutInMilliseconds: puppeteerTimeout,
			chromiumOptions,
			scale,
			browserExecutable,
			port,
			composition: config,
			server,
			indent,
			muted,
			sampleRate: resolvedSampleRate,
			onBrowserLog: null,
			onFrameBuffer: null,
			onFrame: null,
			remotionSharedMemory: null,
			logLevel,
			serializedResolvedPropsWithCustomSchema:
				NoReactInternals.serializeJSONWithSpecialTypes({
					indent: undefined,
					staticBase: null,
					data: config.props,
				}).serializedString,
			offthreadVideoCacheSizeInBytes,
			offthreadVideoThreads,
			parallelEncodingEnabled: isUsingParallelEncoding,
			binariesDirectory,
			compositionStart: 0,
			forSeamlessAacConcatenation,
			onBrowserDownload,
			onArtifact,
			chromeMode,
			imageSequencePattern,
			mediaCacheSizeInBytes,
			preferredEffectBackend,
			onLog,
		});

		if (licenseKey !== null) {
			try {
				await LicensingInternals.internalRegisterUsageEvent({
					event: 'cloud-render',
					host: null,
					succeeded: true,
					licenseKey: licenseKey === 'free-license' ? null : licenseKey,
					isProduction: isProduction ?? true,
					isStill: false,
				});
				Log.verbose({indent, logLevel}, 'Usage event sent successfully');
			} catch (err) {
				Log.error(
					{indent, logLevel},
					LicensingInternals.getUsageEventErrorMessage(err),
				);
				Log.verbose({indent: true, logLevel}, inspect(err));
			}
		}

		if (!updatesDontOverwrite) {
			updateRenderProgress({newline: true, printToConsole: true});
		}

		writeCaptions(captionTrack);
		Log.info(
			{indent, logLevel},
			chalk.blue(
				`${(exists ? '○' : '+').padEnd(LABEL_WIDTH)} ${makeHyperlink({url: `file://${absoluteOutputFile}`, text: relativeOutputLocation, fallback: relativeOutputLocation})}`,
			),
		);
		return;
	}

	stitchingProgress = {
		doneIn: null,
		frames: 0,
		stage: 'encoding',
		totalFrames: totalFrames.length,
		codec,
	};

	const result = await RenderInternals.internalRenderMedia({
		proResBitsPerMacroblock:
			BrowserSafeApis.options.proResBitsPerMacroblockOption.getValue({
				commandLine,
			}).value,
		outputLocation: absoluteOutputFile,
		composition: {
			...config,
			width: width ?? config.width,
			height: height ?? config.height,
			fps: fps ?? config.fps,
			durationInFrames: durationInFrames ?? config.durationInFrames,
		},
		crf: getCrfForCodec({
			crf,
			crfIsFromConfigFile,
			codec,
			indent,
			logLevel,
		}),
		gopSize,
		envVariables,
		frameRange,
		serializedInputPropsWithCustomSchema,
		overwrite,
		pixelFormat: BrowserSafeApis.options.pixelFormatOption.getValue(
			{commandLine},
			{
				uiPixelFormat: pixelFormat,
				compositionDefaultPixelFormat: config.defaultPixelFormat,
			},
		).value,
		proResProfile: BrowserSafeApis.options.proResProfileOption.getValue(
			{commandLine},
			{
				uiProResProfile: proResProfile,
				compositionDefaultProResProfile: config.defaultProResProfile,
			},
		).value,
		x264Preset: x264Preset ?? null,
		jpegQuality: jpegQuality ?? RenderInternals.DEFAULT_JPEG_QUALITY,
		chromiumOptions,
		timeoutInMilliseconds: puppeteerTimeout,
		scale,
		port,
		numberOfGifLoops,
		everyNthFrame,
		logLevel,
		muted,
		enforceAudioTrack,
		browserExecutable,
		ffmpegOverride,
		concurrency,
		serveUrl: urlOrBundle,
		codec,
		audioBitrate,
		videoBitrate,
		encodingMaxRate,
		encodingBufferSize,
		onProgress: (update) => {
			(stitchingProgress as StitchingProgressInput).doneIn =
				update.encodedDoneIn;
			(stitchingProgress as StitchingProgressInput).frames =
				update.encodedFrames;
			(stitchingProgress as StitchingProgressInput).stage = update.stitchStage;
			(renderingProgress as RenderingProgressInput).doneIn =
				update.renderedDoneIn;
			(renderingProgress as RenderingProgressInput).frames =
				update.renderedFrames;
			(
				renderingProgress as RenderingProgressInput
			).timeRemainingInMilliseconds = update.renderEstimatedTime;
			updateRenderProgress({newline: false, printToConsole: true});
		},
		puppeteerInstance,
		onDownload,
		onCtrlCExit: addCleanupCallback,
		indent,
		server,
		cancelSignal: cancelSignal ?? undefined,
		audioCodec,
		preferLossless: false,
		imageFormat,
		disallowParallelEncoding,
		disableSharedMemoryCapture,
		onBrowserLog: null,
		onStart: () => undefined,
		serializedResolvedPropsWithCustomSchema:
			NoReactInternals.serializeJSONWithSpecialTypes({
				data: config.props,
				indent: undefined,
				staticBase: null,
			}).serializedString,
		offthreadVideoCacheSizeInBytes,
		offthreadVideoThreads,
		colorSpace,
		repro: repro ?? false,
		binariesDirectory,
		separateAudioTo: absoluteSeparateAudioTo,
		forSeamlessAacConcatenation,
		compositionStart: 0,
		onBrowserDownload,
		onArtifact,
		metadata: metadata ?? null,
		hardwareAcceleration,
		chromeMode,
		mediaCacheSizeInBytes,
		preferredEffectBackend,
		onLog,
		licenseKey,
		isProduction,
		sampleRate: resolvedSampleRate,
	});
	if (!updatesDontOverwrite) {
		updateRenderProgress({newline: true, printToConsole: true});
	}

	writeCaptions(result.captionTrack);
	if (absoluteSeparateAudioTo) {
		const relativeAudio = path.relative(process.cwd(), absoluteSeparateAudioTo);
		const audioSize = fs.statSync(absoluteSeparateAudioTo).size;
		Log.info(
			{indent, logLevel},
			chalk.blue(
				`${(audioExists ? '○' : '+').padEnd(LABEL_WIDTH, ' ')} ${makeHyperlink({url: `file://${absoluteSeparateAudioTo}`, text: relativeAudio, fallback: absoluteSeparateAudioTo})}`,
			),
			chalk.gray(`${formatBytes(audioSize)}`),
		);
	}

	const {size} = fs.statSync(absoluteOutputFile);
	Log.info(
		{indent, logLevel},
		chalk.blue(
			`${(exists ? '○' : '+').padEnd(LABEL_WIDTH)} ${makeHyperlink({url: `file://${absoluteOutputFile}`, text: relativeOutputLocation, fallback: relativeOutputLocation})}`,
		),
		chalk.gray(`${formatBytes(size)}`),
	);

	Log.verbose({indent, logLevel}, `Slowest frames:`);
	result.slowestFrames.forEach(({frame, time}) => {
		Log.verbose({indent, logLevel}, `  Frame ${frame} (${time.toFixed(3)}ms)`);
	});

	for (const line of RenderInternals.perf.getPerf()) {
		Log.verbose({indent, logLevel}, line);
	}
};
