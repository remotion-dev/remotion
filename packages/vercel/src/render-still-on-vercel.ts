import path from 'path';
import {LicensingInternals} from '@remotion/licensing';
import type {Sandbox} from '@vercel/sandbox';
import type {PreferredEffectBackend} from 'remotion';
import {
	REMOTION_SANDBOX_BUNDLE_DIR,
	SANDBOX_DIR,
} from './internals/sandbox-paths';
import type {
	ChromiumOptions,
	LogLevel,
	RenderStillOnVercelProgress,
	SandboxRenderStillMessage,
	StillImageFormat,
} from './types';

export async function renderStillOnVercel({
	sandbox,
	compositionId,
	inputProps,
	onProgress,
	outputFile: requestedOutputFile = '/tmp/still.png',
	frame = 0,
	imageFormat = 'png',
	jpegQuality = 80,
	envVariables = {},
	chromiumOptions = {},
	scale = 1,
	logLevel = 'info',
	timeoutInMilliseconds = 30000,
	offthreadVideoCacheSizeInBytes,
	mediaCacheSizeInBytes,
	preferredEffectBackend,
	offthreadVideoThreads,
	licenseKey,
}: {
	sandbox: Sandbox;
	compositionId: string;
	inputProps: Record<string, unknown>;
	onProgress?: (progress: RenderStillOnVercelProgress) => Promise<void> | void;
	outputFile?: string;
	frame?: number;
	imageFormat?: StillImageFormat;
	jpegQuality?: number;
	envVariables?: Record<string, string>;
	chromiumOptions?: ChromiumOptions;
	scale?: number;
	logLevel?: LogLevel;
	timeoutInMilliseconds?: number;
	offthreadVideoCacheSizeInBytes?: number | null;
	mediaCacheSizeInBytes?: number | null;
	preferredEffectBackend?: PreferredEffectBackend;
	offthreadVideoThreads?: number | null;
	/** @deprecated Still renders are included in every Remotion License and do not send usage telemetry. */
	licenseKey?: string | null;
	/** @deprecated Still renders are included in every Remotion License and do not send usage telemetry. */
	isProduction?: boolean;
}): Promise<{sandboxFilePath: string; contentType: string}> {
	LicensingInternals.logDeprecatedStillRenderLicenseKey({
		licenseKey: licenseKey ?? null,
		api: 'renderStillOnVercel()',
		option: 'licenseKey',
		logLevel,
	});

	const outputFile = path.posix.resolve(SANDBOX_DIR, requestedOutputFile);
	const renderConfig = {
		serveUrl: REMOTION_SANDBOX_BUNDLE_DIR,
		compositionId,
		inputProps,
		output: outputFile,
		frame,
		imageFormat,
		jpegQuality,
		envVariables,
		chromiumOptions,
		scale,
		logLevel,
		timeoutInMilliseconds,
		offthreadVideoCacheSizeInBytes: offthreadVideoCacheSizeInBytes ?? null,
		mediaCacheSizeInBytes: mediaCacheSizeInBytes ?? null,
		preferredEffectBackend: preferredEffectBackend ?? 'auto',
		offthreadVideoThreads: offthreadVideoThreads ?? null,
		// Older sandbox scripts use null to skip usage reporting.
		licenseKey: null,
		isProduction: null,
		chromeMode: 'headless-shell',
		browserExecutable: null,
		binariesDirectory: null,
	};

	const renderCmd = await sandbox.runCommand({
		cwd: SANDBOX_DIR,
		cmd: 'node',
		args: ['render-still.mjs', JSON.stringify(renderConfig)],
		detached: true,
	});

	let contentType: string = 'application/octet-stream';

	for await (const log of renderCmd.logs()) {
		if (log.stream === 'stdout') {
			try {
				const message: SandboxRenderStillMessage = JSON.parse(log.data);
				if (message.type === 'opening-browser') {
					await onProgress?.({
						stage: 'opening-browser',
						overallProgress: 0,
					});
				} else if (message.type === 'selecting-composition') {
					await onProgress?.({
						stage: 'selecting-composition',
						overallProgress: 0.5,
					});
				} else if (message.type === 'done') {
					contentType = message.contentType;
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
		throw new Error(`Render still failed: ${stderr} ${stdout}`);
	}

	return {sandboxFilePath: outputFile, contentType};
}
