import type {
	BundlerOverrideFn,
	RspackConfiguration,
	RspackOverrideFn,
	WebpackConfiguration,
	WebpackOverrideFn,
} from '@remotion/bundler';
import type {
	BrowserExecutable,
	ChromeMode,
	CodecOrUndefined,
	ColorSpace,
	Crf,
	DefaultCodingAgent,
	DefaultEditor,
	DeleteAfter,
	DoubleClickAction,
	FrameRange,
	NumberOfGifLoops,
	StillImageFormat,
	VideoImageFormat,
} from '@remotion/renderer';
import type {HardwareAccelerationOption} from '@remotion/renderer/client';
import {BrowserSafeApis} from '@remotion/renderer/client';
import {StudioServerInternals} from '@remotion/studio-server';
import type {StudioKeyboardShortcuts} from '@remotion/studio-shared';
import type {AudioContextMode, PreferredEffectBackend} from 'remotion';
import {getBrowser} from './browser';
import {
	getBufferStateDelayInMilliseconds,
	resetBufferStateDelayInMilliseconds,
	setBufferStateDelayInMilliseconds,
} from './buffer-state-delay-in-milliseconds';
import type {Concurrency} from './concurrency';
import {getConcurrency} from './concurrency';
import type {AddElementLibraryOptions} from './element-libraries';
import {
	addElementLibrary,
	getElementLibraries,
	resetElementLibraries,
} from './element-libraries';
import {getEntryPoint, resetEntryPoint, setEntryPoint} from './entry-point';
import {getDotEnvLocation} from './env-file';
import {
	getConfiguredExperimentalNewLayout,
	getExperimentalNewLayout,
	resetExperimentalNewLayout,
	setExperimentalNewLayout,
} from './experimental-new-layout';
import {
	getFfmpegOverrideFunction,
	resetFfmpegOverrideFunction,
	setFfmpegOverrideFunction,
} from './ffmpeg-override';
import {getShouldOutputImageSequence} from './image-sequence';
import {
	getKeyboardShortcuts,
	resetKeyboardShortcuts,
	setKeyboardShortcuts,
} from './keyboard-shortcuts';
import {getMetadata, resetMetadata, setMetadata} from './metadata';
import {
	defaultBundlerOverrideFunction,
	defaultOverrideFunction,
	defaultRspackOverrideFunction,
	getBundlerOverrideFn,
	getRspackOverrideFn,
	getWebpackOverrideFn,
	overrideBundlerConfig,
	overrideRspackConfig,
	overrideWebpackConfig,
	resetBundlerOverrides,
} from './override-webpack';
import {
	getRendererPortFromConfigFile,
	getRendererPortFromConfigFileAndCliFlag,
	getStudioPort,
	resetPreviewServerPorts,
	setPort,
	setRendererPort,
	setStudioPort,
} from './preview-server';
import {getStillFrame, resetStillFrame, setStillFrame} from './still-frame';
import {getWebpackCaching} from './webpack-caching';
import {getWebpackPolling} from './webpack-poll';

export type {
	AddElementLibraryOptions,
	BundlerOverrideFn,
	Concurrency,
	RspackConfiguration,
	RspackOverrideFn,
	StudioKeyboardShortcuts,
	WebpackConfiguration,
	WebpackOverrideFn,
};

const {
	chromiumFlagsOption,
	chromiumFeaturesOption,
	chromiumBlinkFeaturesOption,
	allowHtmlInCanvasOption,
	benchmarkConcurrenciesOption,
	concurrencyOption,
	offthreadVideoCacheSizeInBytesOption,
	x264Option,
	audioBitrateOption,
	videoBitrateOption,
	scaleOption,
	crfOption,
	jpegQualityOption,
	enforceAudioOption,
	overwriteOption,
	chromeModeOption,
	mutedOption,
	videoCodecOption,
	colorSpaceOption,
	disallowParallelEncodingOption,
	disableSharedMemoryCaptureOption,
	deleteAfterOption,
	folderExpiryOption,
	enableCancellationOption,
	enableMultiprocessOnLinuxOption,
	glOption,
	gopSizeOption,
	headlessOption,
	numberOfGifLoopsOption,
	beepOnFinishOption,
	encodingMaxRateOption,
	encodingBufferSizeOption,
	reproOption,
	enableLambdaInsights,
	logLevelOption,
	delayRenderTimeoutInMillisecondsOption,
	publicDirOption,
	binariesDirectoryOption,
	preferLosslessOption,
	framesOption,
	forSeamlessAacConcatenationOption,
	audioCodecOption,
	publicPathOption,
	hardwareAccelerationOption,
	audioLatencyHintOption,
	enableCrossSiteIsolationOption,
	imageSequencePatternOption,
	darkModeOption,
	defaultCodingAgentOption,
	doubleClickActionOption,
	defaultEditorOption,
	defaultPremountInSecondsOption,
	showDiagnosticsOption,
	showLayerFrameNumbersOption,
	preservePitchOnPlaybackOption,
	highContrastOption,
	showPremountingOption,
	askAIOption,
	publicLicenseKeyOption,
	interactivityOption,
	keyboardShortcutsOption,
	canvasTabsOption,
	forceNewStudioOption,
	audioContextModeOption,
	sequenceActivityLimitOption,
	numberOfSharedAudioTagsOption,
	ipv4Option,
	pixelFormatOption,
	browserExecutableOption,
	everyNthFrameOption,
	proResBitsPerMacroblockOption,
	proResProfileOption,
	stillImageFormatOption,
	videoImageFormatOption,
	userAgentOption,
	disableWebSecurityOption,
	ignoreCertificateErrorsOption,
	overrideHeightOption,
	overrideWidthOption,
	overrideFpsOption,
	overrideDurationOption,
	rspackOption,
	outDirOption,
	webpackPollOption,
	imageSequenceOption,
	bundleCacheOption,
	envFileOption,
	runsOption,
	noOpenOption,
	sampleRateOption,
	previewSampleRateOption,
	outputOption,
} = BrowserSafeApis.options;

declare global {
	interface RemotionBundlingOptions {
		/**
		 * Specify the entry point so you don't have to specify it in the
		 * CLI command
		 */
		readonly setEntryPoint: (src: string) => void;

		/**
		 * Whether Webpack bundles should be cached to make
		 * subsequent renders faster. Default: true
		 */
		readonly setCachingEnabled: (flag: boolean) => void;
		/**
		 * @deprecated
		 * Use `setStudioPort()` and `setRendererPort()` instead.
		 */
		readonly setPort: (port: number | undefined) => void;

		/**
		 * Set the HTTP port used by the Studio.
		 * By default, Remotion will try to find a free port.
		 * If you specify a port, but it's not available, Remotion will throw an error.
		 */
		readonly setStudioPort: (port: number | undefined) => void;

		/**
		 * Set the HTTP port used to host the Webpack bundle.
		 * By default, Remotion will try to find a free port.
		 * If you specify a port, but it's not available, Remotion will throw an error.
		 */
		readonly setRendererPort: (port: number | undefined) => void;
		/**
		 * Define the location of the public/ directory.
		 * By default it is a folder named "public" inside the current working directory.
		 * You can set an absolute path or a relative path that will be resolved from the closest package.json location.
		 */
		readonly setPublicDir: (publicDir: string | null) => void;
		readonly overrideBundlerConfig: (f: BundlerOverrideFn) => void;
		readonly overrideRspackConfig: (f: RspackOverrideFn) => void;
		readonly overrideWebpackConfig: (f: WebpackOverrideFn) => void;
	}
	// Legacy config format: New options to not need to be added here.
	interface RemotionConfigObject {
		/**
		 * Change the maximum amount of tracks that are shown in the timeline.
		 * @param maxTracks The maximum amount of timeline tracks that you would like to show.
		 * @default 15
		 */
		readonly setMaxTimelineTracks: (maxTracks: number) => void;
		/**
		 * Enable Keyboard shortcuts in the Remotion Studio.
		 * @param enabled Boolean whether to enable the keyboard shortcuts
		 * @default true
		 */
		readonly setKeyboardShortcutsEnabled: (enableShortcuts: boolean) => void;
		/**
		 * Enable interactive editing in the Remotion Studio.
		 * @param enabled Boolean whether to enable interactive editing
		 * @default true
		 */
		readonly setInteractivityEnabled: (enabled: boolean) => void;
		/**
		 * Enable the tabs above the Remotion Studio canvas.
		 * @param enabled Boolean whether to show the canvas tabs
		 * @default true
		 */
		readonly setCanvasTabsEnabled: (enabled: boolean) => void;
		/**
		 * Enable the experimental Studio layout with sidebar controls and canvas tabs in the menu bar.
		 * @default false
		 */
		readonly setExperimentalNewLayout: (enabled: boolean) => void;
		readonly setShowDiagnostics: (enabled: boolean) => void;
		/**
		 * Allow the experimental HTML-in-canvas capture path in Studio client-side renders.
		 * @default false
		 */
		readonly setAllowHtmlInCanvasEnabled: (enabled: boolean) => void;
		/**
		 * Enable the Rspack bundler instead of Webpack.
		 * @param enabled Boolean whether to enable the Rspack bundler
		 * @default false
		 */
		readonly setRspack: (enabled: boolean) => void;
		/**
		 * @deprecated Use `setRspack()` instead: https://www.remotion.dev/docs/config#setrspack
		 */
		readonly setExperimentalRspackEnabled: (enabled: boolean) => void;
		/**
		 * Set number of shared audio tags. https://www.remotion.dev/docs/player/autoplay#using-the-numberofsharedaudiotags-prop
		 * @param numberOfAudioTags
		 * @default 0
		 */
		readonly setNumberOfSharedAudioTags: (numberOfAudioTags: number) => void;
		/**
		 * Set how the shared AudioContext behaves while Studio playback is paused or buffering.
		 * @default 'suspend-when-idle'
		 */
		readonly setAudioContextMode: (mode: AudioContextMode) => void;
		/**
		 * Enable Webpack polling instead of file system listeners for hot reloading in the Studio.
		 * This is useful if you are using a remote directory or a virtual machine.
		 * @param interval
		 * @default null
		 */
		readonly setWebpackPollingInMilliseconds: (interval: number | null) => void;
		/**
		 * Whether Remotion should open a browser when starting the Studio.
		 * @param should
		 * @default true
		 */
		readonly setShouldOpenBrowser: (should: boolean) => void;
		/**
		 * Set the log level used by the Remotion CLI.
		 * Acceptable values: `'error' | 'warn' | 'info' | 'verbose' | 'trace'`
		 * Default value: `'info'`
		 *
		 * Set this to `'verbose'` to get browser logs and other IO.
		 */
		readonly setLogLevel: (
			newLogLevel: 'trace' | 'verbose' | 'info' | 'warn' | 'error',
		) => void;
		/**
		 * Set the log level used by the Remotion CLI.
		 *
		 * @deprecated Renamed to [`setLogLevel()`](/docs/config#setloglevel).
		 */
		readonly setLevel: (
			newLogLevel: 'trace' | 'verbose' | 'info' | 'warn' | 'error',
		) => void;
		/**
		 * Specify executable path for the browser to use.
		 * Default: null, which will make Remotion find or download a version of said browser.
		 */
		readonly setBrowserExecutable: (
			newBrowserExecutablePath: BrowserExecutable,
		) => void;
		/**
		 * Set how many milliseconds a frame may take to render before it times out.
		 * Default: `30000`
		 */
		readonly setDelayRenderTimeoutInMilliseconds: (
			newPuppeteerTimeout: number,
		) => void;
		/**
		 * @deprecated Renamed to `setDelayRenderTimeoutInMilliseconds`.
		 * Set how many milliseconds a frame may take to render before it times out.
		 * Default: `30000`
		 */
		readonly setTimeoutInMilliseconds: (newPuppeteerTimeout: number) => void;
		readonly setChromiumFlags: (
			flags: Record<string, string | boolean>,
		) => void;
		readonly setChromiumFeatures: (features: Record<string, boolean>) => void;
		readonly setChromiumBlinkFeatures: (
			features: Record<string, boolean>,
		) => void;
		/**
		 * Setting deciding whether to disable CORS and other Chrome security features.
		 * Default: false
		 */
		readonly setChromiumDisableWebSecurity: (should: boolean) => void;
		/**
		 * Setting whether to ignore any invalid SSL certificates, such as self-signed ones.
		 * Default: false
		 */
		readonly setChromiumIgnoreCertificateErrors: (should: boolean) => void;
		/**
		 * If false, will open an actual browser during rendering to observe progress.
		 * Default: true
		 */
		readonly setChromiumHeadlessMode: (should: boolean) => void;
		/**
		 * Set whether to use dark mode for Chrome.
		 * Default: false
		 */
		readonly setChromiumDarkMode: (should: boolean) => void;
		/**
		 * Set the OpenGL rendering backend for Chrome. Possible values: 'egl', 'angle', 'swiftshader', 'swangle', 'vulkan' and 'angle-egl'.
		 * Default: 'swangle' in Lambda, null elsewhere.
		 */
		readonly setChromiumOpenGlRenderer: (
			renderer:
				| 'swangle'
				| 'angle'
				| 'egl'
				| 'swiftshader'
				| 'vulkan'
				| 'angle-egl',
		) => void;
		/**
		 * Set the user agent for Chrome. Only works during rendering.
		 * Default is the default user agent for Chrome
		 */
		readonly setChromiumUserAgent: (userAgent: string | null) => void;
		/**
		 * Set a custom location for a .env file.
		 * Default: `.env`
		 */
		readonly setDotEnvLocation: (file: string) => void;
		/**
		 * Sets how many Puppeteer instances will work on rendering your video in parallel.
		 * Default: `null`, meaning half of the threads available on your CPU.
		 */
		readonly setConcurrency: (newConcurrency: Concurrency) => void;
		/**
		 * @deprecated Renamed to `setJpegQuality`.
		 */
		readonly setQuality: (q: never) => void;
		/**
		 * @deprecated Separated into `setStillImageFormat()` and `setVideoImageFormat()`.
		 */
		readonly setImageFormat: (q: never) => void;
		/**
		 * Set the JPEG quality for the frames.
		 * Must be between 0 and 100.
		 * Default: 80
		 */
		readonly setJpegQuality: (q: number | undefined) => void;
		/** Decide the image format for still renders.
		 */
		readonly setStillImageFormat: (format: StillImageFormat) => void;
		/** Decide in which image format to render. Can be either 'jpeg' or 'png'.
		 * PNG is slower, but supports transparency.
		 */
		readonly setVideoImageFormat: (format: VideoImageFormat) => void;
		/**
		 * Render only a subset of a video.
		 * Pass in a tuple [20, 30] to only render frames 20-30 into a video.
		 * Pass in a single number `20` to only render a single frame as an image.
		 * The frame count starts at 0.
		 */
		readonly setFrameRange: (newFrameRange: FrameRange | null) => void;
		/**
		 * Scales the output dimensions by a factor.
		 * Default: 1.
		 */
		readonly setScale: (newScale: number) => void;
		/**
		 * Specify which frames should be picked for rendering a GIF
		 * Default: 1, which means every frame
		 * https://remotion.dev/docs/render-as-gif
		 */
		readonly setEveryNthFrame: (frame: number) => void;
		/**
		 * Specify the number of Loop a GIF should have.
		 * Default: null (means GIF will loop infinite)
		 */
		readonly setNumberOfGifLoops: (newLoop: NumberOfGifLoops) => void;
		/**
		 * Disable audio output.
		 * Default: false
		 */
		readonly setMuted: (muted: boolean) => void;
		/**
		 * Don't render an audio track if it would be silent.
		 * Default: true
		 */
		readonly setEnforceAudioTrack: (enforceAudioTrack: boolean) => void;

		/**
		 * Prepare a video for later seamless audio concatenation.
		 * Default: false
		 */
		readonly setForSeamlessAacConcatenation: (
			forSeamlessAacConcatenation: boolean,
		) => void;

		/**
		 * Set the output file location string. Default: `out/{composition}.{codec}`
		 */
		readonly setOutputLocation: (newOutputLocation: string) => void;
		/**
		 * If the video file already exists, should Remotion overwrite
		 * the output? Default: true
		 */
		readonly setOverwriteOutput: (newOverwrite: boolean) => void;
		/**
		 * Sets the pixel format in FFmpeg.
		 * See https://trac.ffmpeg.org/wiki/Chroma%20Subsampling for an explanation.
		 * You can override this using the `--pixel-format` Cli flag.
		 */
		readonly setPixelFormat: (
			format:
				| 'yuv420p'
				| 'yuva420p'
				| 'yuv422p'
				| 'yuv444p'
				| 'yuv420p10le'
				| 'yuv422p10le'
				| 'yuv444p10le'
				| 'yuva444p10le',
		) => void;
		/**
		 * Specify the codec for stitching the frames into a video.
		 * Can be `h264` (default), `h265`, `vp8` or `vp9`
		 */
		readonly setCodec: (newCodec: CodecOrUndefined) => void;
		/**
		 * Set the Constant Rate Factor to pass to FFmpeg.
		 * Lower values mean better quality, but be aware that the ranges of
		 * possible values greatly differs between codecs.
		 */
		readonly setCrf: (newCrf: Crf) => void;
		/**
		 * Set the maximum number of frames between two keyframes.
		 * Default: null, which lets the encoder decide.
		 */
		readonly setGopSize: (gopSize: number | null) => void;
		/**
		 * Set to true if don't want a video but an image sequence as the output.
		 */
		readonly setImageSequence: (newImageSequence: boolean) => void;
		/**
		 * Overrides the height of a composition
		 */
		readonly overrideHeight: (newHeight: number) => void;
		/**
		 * Overrides the width of a composition
		 */
		readonly overrideWidth: (newWidth: number) => void;
		/**
		 * Overrides the FPS of a composition
		 */
		readonly overrideFps: (newFps: number) => void;
		/**
		 * Overrides the duration in frames of a composition
		 */
		readonly overrideDuration: (newDuration: number) => void;
		readonly setProResBitsPerMacroblock: (value: number | null) => void;

		/**
		 * Set the ProRes profile.
		 * This method is only valid if the codec has been set to 'prores'.
		 * Possible values: 4444-xq, 4444, hq, standard, light, proxy. Default: 'hq'
		 * See https://avpres.net/FFmpeg/im_ProRes.html for meaning of possible values.
		 */
		readonly setProResProfile: (
			profile:
				| '4444-xq'
				| '4444'
				| 'hq'
				| 'standard'
				| 'light'
				| 'proxy'
				| undefined,
		) => void;

		readonly setX264Preset: (
			profile:
				| 'ultrafast'
				| 'superfast'
				| 'veryfast'
				| 'faster'
				| 'fast'
				| 'medium'
				| 'slow'
				| 'slower'
				| 'veryslow'
				| 'placebo'
				| null,
		) => void;
		/**
		 * Override the arguments that Remotion passes to FFmpeg.
		 * Consult https://remotion.dev/docs/renderer/render-media#ffmpegoverride before using this feature.
		 */
		readonly overrideFfmpegCommand: (
			command: (info: {
				type: 'pre-stitcher' | 'stitcher';
				args: string[];
			}) => string[],
		) => void;

		/**
		 * Set a target audio bitrate to be passed to FFmpeg.
		 */
		readonly setAudioBitrate: (bitrate: string | null) => void;

		/**
		 * Set a target video bitrate to be passed to FFmpeg.
		 * Mutually exclusive with setCrf().
		 */
		readonly setVideoBitrate: (bitrate: string | null) => void;

		/**
		 * Set the audio latency hint that the Studio will
		 * use when playing back audio
		 * Default: 'playback'
		 */
		readonly setAudioLatencyHint: (
			audioLatencyHint: AudioContextLatencyCategory | null,
		) => void;

		/**
		 * Set a maximum bitrate to be passed to FFmpeg.
		 */
		readonly setEncodingMaxRate: (bitrate: string | null) => void;

		/**
		 * Set a buffer size to be passed to FFmpeg.
		 */
		readonly setEncodingBufferSize: (bitrate: string | null) => void;

		/**
		 * Opt into bt709 rendering.
		 */
		readonly setColorSpace: (colorSpace: ColorSpace) => void;

		/**
		 * Use JPEG or PNG screenshots instead of shared-memory capture.
		 * Parallel encoding remains enabled. Default: false.
		 */
		readonly setDisableSharedMemoryCapture: (
			disableSharedMemoryCapture: boolean,
		) => void;

		/**
		 * Disallows the renderer from doing rendering frames and encoding at the same time.
		 * This makes the rendering process more memory-efficient, but possibly slower.
		 * Default: false
		 */
		readonly setDisallowParallelEncoding: (
			disallowParallelEncoding: boolean,
		) => void;

		/**
		 * Enables or disables the Ask AI Modal in Studio
		 */
		readonly setAskAIEnabled: (askAIEnabled: boolean) => void;

		/**
		 * Removes the --single-process flag that gets passed to
			Chromium on Linux by default. This will make the render faster because
			multiple processes can be used, but may cause issues with some Linux
			distributions or if window server libraries are missing.
		 */
		readonly setChromiumMultiProcessOnLinux: (
			multiProcessOnLinux: boolean,
		) => void;

		/**
		 * Whether the Remotion Studio should play a beep sound when a render has finished.
		 */
		readonly setBeepOnFinish: (beepOnFinish: boolean) => void;

		/**
		 * Enable Cross-Site Isolation in the Studio (Sets Cross-Origin-Opener-Policy and Cross-Origin-Embedder-Policy HTTP headers)
		 */
		readonly setEnableCrossSiteIsolation: (
			enableCrossSiteIsolation: boolean,
		) => void;

		/**
		 * Collect information that you can submit to Remotion if asked for a reproduction.
		 */
		readonly setRepro: (enableRepro: boolean) => void;
		/**
		 * The directory where the platform-specific binaries and libraries needed
			for Remotion are located.
		 */
		readonly setBinariesDirectory: (directory: string | null) => void;
		/**
		 * Prefer lossless audio encoding. Default: false
		 */
		readonly setPreferLosslessAudio: (lossless: boolean) => void;
		/**
		 * Prefer lossless audio encoding. Default: false
		 */
		readonly setPublicPath: (publicPath: string | null) => void;
		/**
		 * Set the pattern for naming image sequence files. Supports [frame] and [ext] replacements.
		 * @param pattern The pattern string, e.g. 'frame_[frame].[ext]'.
		 */
		readonly setImageSequencePattern: (pattern: string | null) => void;
		/**
		 * Set the public license key for your company license.
		 * Obtain it from https://www.remotion.dev/dashboard (License keys page)
		 * Pass "free-license" if you are eligible for the free license.
		 */
		readonly setPublicLicenseKey: (key: string | null) => void;
	}
}

type FlatConfig = RemotionConfigObject &
	RemotionBundlingOptions & {
		/**
		 * Add an Element Library to the Remotion Studio.
		 */
		addElementLibrary: (options: AddElementLibraryOptions) => void;
		/**
		 * Override keyboard shortcuts in the Remotion Studio.
		 * Omitted actions use their default shortcut. Set an action to null to disable it.
		 */
		setKeyboardShortcuts: (shortcuts: StudioKeyboardShortcuts) => void;
		/** Set the hidden Sequence Activity limit in Studio. Default: Infinity. Set to 0 to disable. */
		setSequenceActivityLimit: (limit: number) => void;
		/**
		 * Set the audio codec to use for the output video.
		 * See the Encoding guide in the docs for defaults and available options.
		 */
		setAudioCodec: (codec: 'pcm-16' | 'aac' | 'mp3' | 'opus') => void;
		setOffthreadVideoCacheSizeInBytes: (size: number | null) => void;
		/**
		 * Forces starting a new Studio instance even if one is already running on the same port for the same project.
		 * Default: false
		 */
		setForceNewStudioEnabled: (forceNew: boolean) => void;
		/**
		 * Set the editor used when opening files from Remotion Studio.
		 */
		setDefaultEditor: (editor: DefaultEditor) => void;
		/**
		 * Set the default premount duration in seconds in Remotion Studio.
		 * Default: 2.
		 */
		setDefaultPremountInSeconds: (seconds: number) => void;
		/** Increase contrast in Remotion Studio. Defaults to false. */
		setHighContrast: (enabled: boolean) => void;
		/**
		 * Show premounting indicators in the Studio timeline.
		 * @default false
		 */
		setShowPremounting: (show: boolean) => void;
		/**
		 * Show the current frame number inside sequence layers in the Studio timeline.
		 * @default false
		 */
		setShowLayerFrameNumbers: (show: boolean) => void;
		/**
		 * Set the coding agent used by Remotion Studio.
		 */
		setDefaultCodingAgent: (codingAgent: DefaultCodingAgent) => void;
		/** Choose the source action for double-clicks in Remotion Studio. */
		setDoubleClickAction: (action: DoubleClickAction) => void;
		setDeleteAfter: (day: DeleteAfter | null) => void;
		/**
		 * Set whether S3 buckets should be allowed to expire.
		 */
		setEnableFolderExpiry: (value: boolean | null) => void;
		/**
		 * Allow `npx remotion lambda render` to cancel a render when Ctrl+C is pressed.
		 */
		setEnableCancellation: (value: boolean) => void;
		/**
		 * Set whether Lambda Insights should be enabled when deploying a function.
		 */
		setLambdaInsights: (value: boolean) => void;
		/**
		 * Set the amount of milliseconds after which the Player in the Studio will display a buffering UI after the Player has entered a buffer state.
		 */
		setBufferStateDelayInMilliseconds: (delay: number | null) => void;

		/**
		 * Metadata to be embedded into the output video file.
		 */
		setMetadata: (metadata: Record<string, string>) => void;
		/**
		 *
		 */
		setHardwareAcceleration: (
			hardwareAccelerationOption: HardwareAccelerationOption,
		) => void;
		/**
		 * Forces Remotion to bind to an IPv4 interface for the Studio server.
		 * Default: false
		 */
		setIPv4: (ipv4: boolean) => void;
		/**
		 * Define the output directory for `npx remotion bundle`.
		 * Default: `build` in the Remotion root.
		 */
		setBundleOutDir: (outDir: string | null) => void;
		/**
		 * Choose between using Chrome Headless Shell or Chrome for Testing
		 */
		setChromeMode: (chromeMode: ChromeMode) => void;
		/**
		 * Set how many times the video should be rendered during a benchmark.
		 * Default: 3
		 */
		setBenchmarkRuns: (runs: number) => void;
		/**
		 * Set which concurrency values should be used during a benchmark.
		 * Pass a comma-separated string of numbers, e.g. "1,4,8".
		 * Default: null (uses the --concurrency value)
		 */
		setBenchmarkConcurrencies: (concurrencies: string | null) => void;
		/**
		 * Set the audio sample rate for rendered output.
		 * Default: 48000
		 */
		setSampleRate: (sampleRate: number) => void;
		/**
		 * Set the audio sample rate for preview playback.
		 * Default: null, which uses 48000 Hz.
		 */
		setPreviewSampleRate: (sampleRate: number | null) => void;
		/**
		 * Preferred implementation for [effects](https://www.remotion.dev/docs/effects)
		 * in Studio and renders. Default: auto.
		 */
		setPreferredEffectBackend: (backend: PreferredEffectBackend) => void;
		/**
		 * Preserve @remotion/media audio pitch when changing the Studio playback speed.
		 * Does not affect clip-level speed changes or rendered output.
		 * @default true
		 */
		setPreservePitchOnPlayback: (enabled: boolean) => void;
		/**
		 * @deprecated 'The config format has changed. Change `Config.Bundling.*()` calls to `Config.*()` in your config file.'
		 */
		Bundling: void;
		/**
		 * @deprecated 'The config format has changed. Change `Config.Preview.*()` calls to `Config.*()` in your config file.'
		 */
		Preview: void;
		/**
		 * @deprecated 'The config format has changed. Change `Config.Log.*()` calls to `Config.*()` in your config file.'
		 */
		Log: void;
		/**
		 * @deprecated 'The config format has changed. Change `Config.Puppeteer.*()` calls to `Config.*()` in your config file.'
		 */
		Puppeteer: void;
		/**
		 * @deprecated 'The config format has changed. Change `Config.Rendering.*()` calls to `Config.*()` in your config file.'
		 */
		Rendering: void;
		/**
		 * @deprecated 'The config format has changed. Change `Config.Output.*()` calls to `Config.*()` in your config file.'
		 */
		Output: void;
	};

export const Config: FlatConfig = {
	get Bundling() {
		throw new Error(
			'The config format has changed. Change `Config.Bundling.*()` calls to `Config.*()` in your config file.',
		);
	},
	get Rendering() {
		throw new Error(
			'The config format has changed. Change `Config.Rendering.*()` calls to `Config.*()` in your config file.',
		);
	},
	get Output() {
		throw new Error(
			'The config format has changed. Change `Config.Output.*()` calls to `Config.*()` in your config file.',
		);
	},
	get Log() {
		throw new Error(
			'The config format has changed. Change `Config.Log.*()` calls to `Config.*()` in your config file.',
		);
	},
	get Preview() {
		throw new Error(
			'The config format has changed. Change `Config.Preview.*()` calls to `Config.*()` in your config file.',
		);
	},
	get Puppeteer() {
		throw new Error(
			'The config format has changed. Change `Config.Puppeteer.*()` calls to `Config.*()` in your config file.',
		);
	},
	addElementLibrary,
	setMaxTimelineTracks: StudioServerInternals.setMaxTimelineTracks,
	setKeyboardShortcutsEnabled: keyboardShortcutsOption.setConfig,
	setKeyboardShortcuts,
	setInteractivityEnabled: interactivityOption.setConfig,
	setPreservePitchOnPlayback: preservePitchOnPlaybackOption.setConfig,
	setShowDiagnostics: showDiagnosticsOption.setConfig,
	setCanvasTabsEnabled: canvasTabsOption.setConfig,
	setExperimentalNewLayout,
	setSequenceActivityLimit: sequenceActivityLimitOption.setConfig,
	setAllowHtmlInCanvasEnabled: allowHtmlInCanvasOption.setConfig,
	setRspack: rspackOption.setConfig,
	setExperimentalRspackEnabled: rspackOption.setConfig,
	setNumberOfSharedAudioTags: numberOfSharedAudioTagsOption.setConfig,
	setAudioContextMode: audioContextModeOption.setConfig,
	setWebpackPollingInMilliseconds: webpackPollOption.setConfig,
	setShouldOpenBrowser: noOpenOption.setConfig,
	setBufferStateDelayInMilliseconds,
	overrideBundlerConfig,
	overrideRspackConfig,
	overrideWebpackConfig,
	setCachingEnabled: bundleCacheOption.setConfig,
	setPort,
	setStudioPort,
	setRendererPort,
	setPublicDir: publicDirOption.setConfig,
	setEntryPoint,
	setLogLevel: logLevelOption.setConfig,
	setLevel: logLevelOption.setConfig,
	setBrowserExecutable: browserExecutableOption.setConfig,
	setTimeoutInMilliseconds: delayRenderTimeoutInMillisecondsOption.setConfig,
	setDelayRenderTimeoutInMilliseconds:
		delayRenderTimeoutInMillisecondsOption.setConfig,
	setChromiumFlags: chromiumFlagsOption.setConfig,
	setChromiumFeatures: chromiumFeaturesOption.setConfig,
	setChromiumBlinkFeatures: chromiumBlinkFeaturesOption.setConfig,
	setChromiumDisableWebSecurity: disableWebSecurityOption.setConfig,
	setChromiumIgnoreCertificateErrors: ignoreCertificateErrorsOption.setConfig,
	setChromiumHeadlessMode: headlessOption.setConfig,
	setChromiumOpenGlRenderer: glOption.setConfig,
	setChromiumUserAgent: userAgentOption.setConfig,
	setDotEnvLocation: envFileOption.setConfig,
	setConcurrency: concurrencyOption.setConfig,
	setChromiumMultiProcessOnLinux: enableMultiprocessOnLinuxOption.setConfig,
	setChromiumDarkMode: darkModeOption.setConfig,
	setQuality: () => {
		throw new Error(
			'setQuality() has been renamed - use setJpegQuality() instead.',
		);
	},
	setImageFormat: () => {
		throw new Error(
			'Config.setImageFormat() has been renamed - use Config.setVideoImageFormat() instead (default "jpeg"). For rendering stills, use Config.setStillImageFormat() (default "png")',
		);
	},
	setJpegQuality: jpegQualityOption.setConfig,
	setStillImageFormat: stillImageFormatOption.setConfig,
	setVideoImageFormat: videoImageFormatOption.setConfig,
	setMetadata,
	setEncodingMaxRate: encodingMaxRateOption.setConfig,
	setEncodingBufferSize: encodingBufferSizeOption.setConfig,
	setFrameRange: framesOption.setConfig,
	setScale: scaleOption.setConfig,
	setEveryNthFrame: everyNthFrameOption.setConfig,
	setNumberOfGifLoops: numberOfGifLoopsOption.setConfig,
	setMuted: mutedOption.setConfig,
	setEnforceAudioTrack: enforceAudioOption.setConfig,
	setOutputLocation: outputOption.setConfig,
	setOverwriteOutput: overwriteOption.setConfig,
	setChromeMode: chromeModeOption.setConfig,
	setPixelFormat: pixelFormatOption.setConfig,
	setCodec: videoCodecOption.setConfig,
	setCrf: crfOption.setConfig,
	setGopSize: gopSizeOption.setConfig,
	setImageSequence: imageSequenceOption.setConfig,
	setProResBitsPerMacroblock: proResBitsPerMacroblockOption.setConfig,
	setProResProfile: proResProfileOption.setConfig,
	setX264Preset: x264Option.setConfig,
	setAudioBitrate: audioBitrateOption.setConfig,
	setVideoBitrate: videoBitrateOption.setConfig,
	setAudioLatencyHint: audioLatencyHintOption.setConfig,
	setForSeamlessAacConcatenation: forSeamlessAacConcatenationOption.setConfig,
	overrideHeight: overrideHeightOption.setConfig,
	overrideWidth: overrideWidthOption.setConfig,
	overrideFps: overrideFpsOption.setConfig,
	overrideDuration: overrideDurationOption.setConfig,
	overrideFfmpegCommand: setFfmpegOverrideFunction,
	setAudioCodec: audioCodecOption.setConfig,
	setOffthreadVideoCacheSizeInBytes:
		offthreadVideoCacheSizeInBytesOption.setConfig,
	setDeleteAfter: deleteAfterOption.setConfig,
	setColorSpace: colorSpaceOption.setConfig,
	setDisallowParallelEncoding: disallowParallelEncodingOption.setConfig,
	setDisableSharedMemoryCapture: disableSharedMemoryCaptureOption.setConfig,
	setBeepOnFinish: beepOnFinishOption.setConfig,
	setEnableFolderExpiry: folderExpiryOption.setConfig,
	setEnableCancellation: enableCancellationOption.setConfig,
	setRepro: reproOption.setConfig,
	setLambdaInsights: enableLambdaInsights.setConfig,
	setBinariesDirectory: binariesDirectoryOption.setConfig,
	setPreferLosslessAudio: preferLosslessOption.setConfig,
	setPublicPath: publicPathOption.setConfig,
	setImageSequencePattern: imageSequencePatternOption.setConfig,
	setHardwareAcceleration: hardwareAccelerationOption.setConfig,
	setEnableCrossSiteIsolation: enableCrossSiteIsolationOption.setConfig,
	setAskAIEnabled: askAIOption.setConfig,
	setPublicLicenseKey: publicLicenseKeyOption.setConfig,
	setDefaultCodingAgent: defaultCodingAgentOption.setConfig,
	setDoubleClickAction: doubleClickActionOption.setConfig,
	setDefaultEditor: defaultEditorOption.setConfig,
	setDefaultPremountInSeconds: defaultPremountInSecondsOption.setConfig,
	setHighContrast: highContrastOption.setConfig,
	setShowPremounting: showPremountingOption.setConfig,
	setShowLayerFrameNumbers: showLayerFrameNumbersOption.setConfig,
	setForceNewStudioEnabled: forceNewStudioOption.setConfig,
	setIPv4: ipv4Option.setConfig,
	setBundleOutDir: outDirOption.setConfig,
	setBenchmarkRuns: runsOption.setConfig,
	setBenchmarkConcurrencies: benchmarkConcurrenciesOption.setConfig,
	setSampleRate: sampleRateOption.setConfig,
	setPreferredEffectBackend:
		BrowserSafeApis.options.preferredEffectBackendOption.setConfig,
	setPreviewSampleRate: previewSampleRateOption.setConfig,
};

type BrowserSafeConfigOption = {
	cliFlag: string;
	getValue: (values: {commandLine: Record<string, unknown>}) => {
		value: unknown;
		source: string;
	};
	setConfig: (value: never) => void;
	reset?: () => void;
};

const getDefaultConfigValue = (option: BrowserSafeConfigOption) => {
	for (const cliValue of [undefined, null]) {
		const result = option.getValue({
			commandLine: {[option.cliFlag]: cliValue},
		});
		if (result.source !== 'cli') {
			return result.value;
		}
	}

	throw new Error(`Could not determine the default for --${option.cliFlag}`);
};

const configSetters = new Set(
	Object.values(Object.getOwnPropertyDescriptors(Config))
		.map((descriptor) => descriptor.value)
		.filter(
			(value): value is (...args: never[]) => unknown =>
				typeof value === 'function',
		),
);

const browserSafeConfigOptionResets = Object.values(BrowserSafeApis.options)
	.filter((option) => configSetters.has(option.setConfig))
	.map((untypedOption): (() => void) => {
		const option = untypedOption as unknown as BrowserSafeConfigOption;
		if (option.reset) {
			return option.reset;
		}

		const defaultValue = getDefaultConfigValue(option);
		return () => option.setConfig(defaultValue as never);
	});

const resetBrowserSafeConfigOptions = () => {
	for (const reset of browserSafeConfigOptionResets) {
		reset();
	}
};

const resetConfigOptions = () => {
	resetBrowserSafeConfigOptions();
	resetExperimentalNewLayout();
	StudioServerInternals.resetMaxTimelineTracks();
	resetBufferStateDelayInMilliseconds();
	resetElementLibraries();
	resetKeyboardShortcuts();
	resetEntryPoint();
	resetFfmpegOverrideFunction();
	resetMetadata();
	resetBundlerOverrides();
	resetPreviewServerPorts();
	resetStillFrame();
};

export const ConfigInternals = {
	getConfiguredExperimentalNewLayout,
	getExperimentalNewLayout,
	getBrowser,
	getStudioPort,
	getRendererPortFromConfigFile,
	getRendererPortFromConfigFileAndCliFlag,
	getConcurrency,
	getStillFrame,
	getShouldOutputImageSequence,
	getDotEnvLocation,
	getBundlerOverrideFn,
	getRspackOverrideFn,
	getWebpackOverrideFn,
	getWebpackCaching,
	getOutputLocation: outputOption.getConfigValue,
	setStillFrame,
	getMaxTimelineTracks: StudioServerInternals.getMaxTimelineTracks,
	defaultOverrideFunction,
	defaultBundlerOverrideFunction,
	defaultRspackOverrideFunction,
	getFfmpegOverrideFunction,
	getMetadata,
	getEntryPoint,
	getWebpackPolling,
	getBufferStateDelayInMilliseconds,
	getElementLibraries,
	getKeyboardShortcuts,
	getOutputCodecOrUndefined: BrowserSafeApis.getOutputCodecOrUndefined,
	resetConfigOptions,
};
