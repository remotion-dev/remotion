import type {Sandbox} from '@vercel/sandbox';
import type {PreferredEffectBackend} from 'remotion';
import {
	getSandboxOutputPath,
	REMOTION_SANDBOX_BUNDLE_DIR,
	SANDBOX_DIR,
} from './internals/sandbox-paths';
import type {
	AudioCodec,
	Bitrate,
	ChromiumOptions,
	Codec,
	ColorSpace,
	FrameRange,
	HardwareAccelerationOption,
	LogLevel,
	PixelFormat,
	ProResProfile,
	RenderMediaOnVercelProgress,
	SandboxRenderMediaMessage,
	VercelBlobUploadOptions,
	VideoImageFormat,
	X264Preset,
} from './types';

const DEFAULT_DETACHED_SANDBOX_TIMEOUT = 30 * 60 * 1000;

type RenderMediaOnVercelBaseOptions = {
	sandbox: Sandbox;
	compositionId: string;
	inputProps: Record<string, unknown>;
	onProgress?: (progress: RenderMediaOnVercelProgress) => Promise<void> | void;
	outputFile?: string;
	codec?: Codec;
	crf?: number | null;
	imageFormat?: VideoImageFormat | null;
	pixelFormat?: PixelFormat | null;
	envVariables?: Record<string, string>;
	frameRange?: FrameRange | null;
	everyNthFrame?: number;
	proResProfile?: ProResProfile;
	chromiumOptions?: ChromiumOptions;
	scale?: number;
	preferLossless?: boolean;
	enforceAudioTrack?: boolean;
	disallowParallelEncoding?: boolean;
	disableSharedMemoryCapture?: boolean;
	concurrency?: number | string | null;
	metadata?: Record<string, string> | null;
	licenseKey?: string | null;
	isProduction?: boolean;
	videoBitrate?: Bitrate | null;
	audioBitrate?: Bitrate | null;
	encodingMaxRate?: Bitrate | null;
	encodingBufferSize?: Bitrate | null;
	muted?: boolean;
	numberOfGifLoops?: number | null;
	x264Preset?: X264Preset | null;
	gopSize?: number | null;
	proResBitsPerMacroblock?: number | null;
	colorSpace?: ColorSpace;
	jpegQuality?: number;
	audioCodec?: AudioCodec | null;
	logLevel?: LogLevel;
	timeoutInMilliseconds?: number;
	forSeamlessAacConcatenation?: boolean;
	separateAudioTo?: string | null;
	hardwareAcceleration?: HardwareAccelerationOption;
	offthreadVideoCacheSizeInBytes?: number | null;
	mediaCacheSizeInBytes?: number | null;
	preferredEffectBackend?: PreferredEffectBackend;
	offthreadVideoThreads?: number | null;
	sampleRate?: number;
	detachedSandboxTimeoutInMilliseconds?: number;
};

type RenderMediaOnVercelRegularOptions = RenderMediaOnVercelBaseOptions & {
	detached?: false;
};

type RenderMediaOnVercelDetachedOptions = RenderMediaOnVercelBaseOptions & {
	detached: true;
	vercelBlob: VercelBlobUploadOptions;
};

type RenderMediaOnVercelFunction = {
	(
		options: RenderMediaOnVercelDetachedOptions,
	): Promise<{sandboxId: string; cmdId: string; outputFile: string}>;
	(
		options: RenderMediaOnVercelRegularOptions,
	): Promise<{sandboxFilePath: string; contentType: string}>;
};

const internalRenderMediaOnVercel = async (
	options:
		| RenderMediaOnVercelRegularOptions
		| RenderMediaOnVercelDetachedOptions,
): Promise<
	| {sandboxFilePath: string; contentType: string}
	| {sandboxId: string; cmdId: string; outputFile: string}
> => {
	const {
		sandbox,
		compositionId,
		inputProps,
		onProgress,
		outputFile: requestedOutputFile = '/tmp/video.mp4',
		codec = 'h264',
		crf,
		imageFormat,
		pixelFormat,
		envVariables = {},
		frameRange,
		everyNthFrame = 1,
		proResProfile,
		chromiumOptions = {},
		scale = 1,
		preferLossless = false,
		enforceAudioTrack = false,
		disallowParallelEncoding = false,
		disableSharedMemoryCapture = false,
		concurrency,
		metadata,
		licenseKey,
		isProduction,
		videoBitrate,
		audioBitrate,
		encodingMaxRate,
		encodingBufferSize,
		muted = false,
		numberOfGifLoops,
		x264Preset,
		gopSize,
		proResBitsPerMacroblock,
		colorSpace = 'default',
		jpegQuality = 80,
		audioCodec,
		logLevel = 'info',
		timeoutInMilliseconds = 30000,
		forSeamlessAacConcatenation = false,
		separateAudioTo,
		hardwareAcceleration = 'disable',
		offthreadVideoCacheSizeInBytes,
		mediaCacheSizeInBytes,
		preferredEffectBackend,
		offthreadVideoThreads,
		sampleRate,
		detached = false,
		detachedSandboxTimeoutInMilliseconds = DEFAULT_DETACHED_SANDBOX_TIMEOUT,
	} = options;
	const vercelBlob = options.detached ? options.vercelBlob : undefined;

	if (detached && !vercelBlob) {
		throw new Error(
			'The vercelBlob option is required when detached is set to true.',
		);
	}

	const renderConfig = {
		serveUrl: REMOTION_SANDBOX_BUNDLE_DIR,
		compositionId,
		inputProps,
		outputLocation: requestedOutputFile,
		codec,
		crf: crf ?? null,
		imageFormat: imageFormat ?? null,
		pixelFormat: pixelFormat ?? null,
		envVariables,
		frameRange: frameRange ?? null,
		everyNthFrame,
		proResProfile: proResProfile ?? null,
		chromiumOptions,
		scale,
		preferLossless,
		enforceAudioTrack,
		disallowParallelEncoding,
		disableSharedMemoryCapture,
		concurrency: concurrency ?? null,
		metadata: metadata ?? null,
		licenseKey: licenseKey ?? null,
		isProduction: isProduction ?? null,
		videoBitrate: videoBitrate ?? null,
		audioBitrate: audioBitrate ?? null,
		encodingMaxRate: encodingMaxRate ?? null,
		encodingBufferSize: encodingBufferSize ?? null,
		muted,
		numberOfGifLoops: numberOfGifLoops ?? null,
		x264Preset: x264Preset ?? null,
		gopSize: gopSize ?? null,
		proResBitsPerMacroblock: proResBitsPerMacroblock ?? null,
		colorSpace,
		jpegQuality,
		audioCodec: audioCodec ?? null,
		logLevel,
		timeoutInMilliseconds,
		forSeamlessAacConcatenation,
		separateAudioTo: separateAudioTo ?? null,
		hardwareAcceleration,
		offthreadVideoCacheSizeInBytes: offthreadVideoCacheSizeInBytes ?? null,
		mediaCacheSizeInBytes: mediaCacheSizeInBytes ?? null,
		preferredEffectBackend: preferredEffectBackend ?? 'auto',
		offthreadVideoThreads: offthreadVideoThreads ?? null,
		chromeMode: 'headless-shell',
		browserExecutable: null,
		binariesDirectory: null,
		repro: false,
		sampleRate: sampleRate ?? 48000,
		vercelBlob: vercelBlob
			? {
					blobPath: vercelBlob.blobPath ?? null,
					access: vercelBlob.access,
				}
			: null,
	};

	const renderCmd = await sandbox.runCommand({
		cwd: SANDBOX_DIR,
		cmd: 'node',
		args: ['render-video.mjs', JSON.stringify(renderConfig)],
		detached: true,
		env: vercelBlob ? {BLOB_READ_WRITE_TOKEN: vercelBlob.blobToken} : undefined,
	});
	const outputFile = getSandboxOutputPath(sandbox, requestedOutputFile);

	if (detached) {
		await sandbox.extendTimeout(detachedSandboxTimeoutInMilliseconds);

		return {
			sandboxId:
				'sandboxId' in sandbox && typeof sandbox.sandboxId === 'string'
					? sandbox.sandboxId
					: sandbox.name,
			cmdId: renderCmd.cmdId,
			outputFile,
		};
	}

	let contentType: string = 'application/octet-stream';

	for await (const log of renderCmd.logs()) {
		if (log.stream === 'stdout') {
			try {
				const message: SandboxRenderMediaMessage = JSON.parse(log.data);
				if (message.stage === 'done') {
					contentType = message.contentType;
				} else if (
					message.stage === 'opening-browser' ||
					message.stage === 'selecting-composition' ||
					message.stage === 'render-progress'
				) {
					await onProgress?.(message);
				}
			} catch {
				// Not JSON, ignore
			}
		}
	}

	const renderResult = await renderCmd.wait();
	if (renderResult.exitCode !== 0) {
		const stderr = await renderResult.stderr();
		const stdout = await renderResult.stdout();
		throw new Error(`Render failed: ${stderr} ${stdout}`);
	}

	return {sandboxFilePath: outputFile, contentType};
};

export const renderMediaOnVercel =
	internalRenderMediaOnVercel as RenderMediaOnVercelFunction;
