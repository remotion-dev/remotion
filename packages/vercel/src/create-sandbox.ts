import {Sandbox} from '@vercel/sandbox';
import {script as renderStillScript} from './generated/render-still-script';
import {script as renderVideoScript} from './generated/render-video-script';
import {script as uploadBlobScript} from './generated/upload-blob-script';
import {createDisposableSandbox} from './internals/disposable';
import {installBrowser} from './internals/install-browser';
import {installJsDependencies} from './internals/install-js-dependencies';
import {installSystemDependencies} from './internals/install-system-dependencies';
import {patchCompositor} from './internals/patch-compositor';
import {SANDBOX_DIR} from './internals/sandbox-paths';
import type {CreateSandboxOnProgress, VercelSandbox} from './types';

type CreateSandboxResources = NonNullable<
	NonNullable<Parameters<typeof Sandbox.create>[0]>['resources']
>;

export const SANDBOX_CREATING_TIMEOUT = 5 * 60 * 1000;

export async function createSandbox({
	architecture = 'amd64',
	onProgress,
	resources = {vcpus: 4},
	timeoutInMilliseconds = SANDBOX_CREATING_TIMEOUT,
}: {
	architecture?: 'amd64' | 'arm64';
	onProgress?: CreateSandboxOnProgress;
	resources?: CreateSandboxResources;
	timeoutInMilliseconds?: number;
} = {}): Promise<VercelSandbox> {
	if (architecture !== 'amd64' && architecture !== 'arm64') {
		throw new Error('Sandbox architecture must be "amd64" or "arm64".');
	}

	if (architecture === 'arm64' && !('architecture' in Sandbox.prototype)) {
		throw new Error(
			'ARM64 requires @vercel/sandbox 5.1.0 or later. Upgrade @vercel/sandbox to use architecture: "arm64".',
		);
	}

	const report = async (progress: number, message: string) => {
		await onProgress?.({progress, message});
	};

	// SDK v5 removed runtime. Amazon Linux images only support amd64.
	const useLegacyRuntime =
		!('image' in Sandbox.prototype) || 'runtime' in Sandbox.prototype;
	const sandbox = await createDisposableSandbox({
		...(useLegacyRuntime
			? {runtime: 'node24'}
			: {
					image:
						architecture === 'arm64'
							? 'vercel/sandbox/node:24'
							: 'vercel/sandbox/node:al-24',
					architecture,
					region: architecture === 'arm64' ? 'iad1' : undefined,
					persistent: false,
				}),
		resources,
		timeout: timeoutInMilliseconds,
	});

	if (architecture === 'arm64') {
		await sandbox.mkDir(SANDBOX_DIR);
	}

	// Preparation has 2 stages with weights:
	// - System dependencies: 75%
	// - Downloading browser: 25%
	const WEIGHT_SYS_DEPS = 0.75;
	const WEIGHT_BROWSER = 0.25;

	await report(0, 'Installing system dependencies...');

	// Stage 1: Install system dependencies (75%)
	await installSystemDependencies({
		sandbox,
		architecture,
		onProgress: async (stageProgress: number) => {
			await report(
				stageProgress * WEIGHT_SYS_DEPS,
				'Installing system dependencies...',
			);
		},
	});

	await report(WEIGHT_SYS_DEPS, 'Installing JS dependencies...');

	// Install renderer and blob SDK
	await installJsDependencies({sandbox, architecture});

	if (architecture === 'amd64') {
		await patchCompositor({sandbox});
	}

	// Stage 2: Download browser (25%)
	await report(WEIGHT_SYS_DEPS, 'Downloading browser...');
	await installBrowser({
		sandbox,
		onProgress: async (browserProgress: number) => {
			await report(
				WEIGHT_SYS_DEPS + browserProgress * WEIGHT_BROWSER,
				'Downloading browser...',
			);
		},
	});

	const encoder = new TextEncoder();
	await sandbox.writeFiles([
		{
			path: `${SANDBOX_DIR}/package.json`,
			content: encoder.encode(JSON.stringify({type: 'module'})),
		},
		{
			path: `${SANDBOX_DIR}/render-video.mjs`,
			content: encoder.encode(renderVideoScript),
		},
		{
			path: `${SANDBOX_DIR}/render-still.mjs`,
			content: encoder.encode(renderStillScript),
		},
		{
			path: `${SANDBOX_DIR}/upload-blob.mjs`,
			content: encoder.encode(uploadBlobScript),
		},
	]);

	await report(1, 'Sandbox ready');

	return sandbox;
}
