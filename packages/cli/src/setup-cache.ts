import {existsSync} from 'fs';
import path from 'path';
import type {
	BundlerOverrideFn,
	MandatoryBundleInternalsOptions,
	RspackOverrideFn,
	WebpackOverrideFn,
} from '@remotion/bundler';
import {BundlerInternals} from '@remotion/bundler';
import type {LogLevel} from '@remotion/renderer';
import {RenderInternals} from '@remotion/renderer';
import type {BundlingState, CopyingState} from '@remotion/studio-server';
import type {GitSource, RenderDefaults} from '@remotion/studio-shared';
import {ConfigInternals} from './config';
import {Log} from './log';
import type {SymbolicLinksState} from './progress-bar';
import {
	createOverwriteableCliOutput,
	makeBundlingAndCopyProgress,
} from './progress-bar';
import {shouldUseNonOverlayingLogger} from './should-use-non-overlaying-logger';

export const bundleOnCliOrTakeServeUrl = async ({
	getRenderDefaults,
	fullPath,
	remotionRoot,
	publicDir,
	onProgress,
	indentOutput,
	logLevel,
	onDirectoryCreated,
	quietProgress,
	quietFlag,
	outDir,
	gitSource,
	bufferStateDelayInMilliseconds,
	maxTimelineTracks,
	publicPath,
	audioLatencyHint,
	askAIEnabled,
	keyboardShortcutsEnabled,
	rspack,
	shouldCache,
	bundlerOverride,
	rspackOverride,
	webpackOverride,
}: {
	getRenderDefaults: () => RenderDefaults;
	fullPath: string;
	remotionRoot: string;
	publicDir: string | null;
	onProgress: (params: {
		bundling: BundlingState;
		copying: CopyingState;
	}) => void;
	indentOutput: boolean;
	logLevel: LogLevel;
	onDirectoryCreated: (path: string) => void;
	quietProgress: boolean;
	quietFlag: boolean;
	outDir: string | null;
	gitSource: GitSource | null;
	bufferStateDelayInMilliseconds: number | null;
	maxTimelineTracks: number | null;
	publicPath: string | null;
	audioLatencyHint: AudioContextLatencyCategory | null;
	askAIEnabled: boolean;
	keyboardShortcutsEnabled: boolean;
	rspack: boolean;
	shouldCache: boolean;
	bundlerOverride: BundlerOverrideFn | null;
	rspackOverride: RspackOverrideFn | null;
	webpackOverride: WebpackOverrideFn | null;
}): Promise<{
	urlOrBundle: string;
	cleanup: () => void;
}> => {
	const isServeUrl = RenderInternals.isServeUrl(fullPath);
	const isBundle =
		existsSync(fullPath) && existsSync(path.join(fullPath, 'index.html'));
	if (isServeUrl || isBundle) {
		onProgress({
			bundling: {
				doneIn: 0,
				progress: 1,
			},
			copying: {
				bytes: 0,
				doneIn: 0,
			},
		});
		return {
			urlOrBundle: fullPath,
			cleanup: () => Promise.resolve(undefined),
		};
	}

	const bundled = await bundleOnCli({
		getRenderDefaults,
		fullPath,
		remotionRoot,
		publicDir,
		onProgressCallback: onProgress,
		indent: indentOutput,
		logLevel,
		onDirectoryCreated,
		quietProgress,
		quietFlag,
		outDir,
		gitSource,
		bufferStateDelayInMilliseconds,
		maxTimelineTracks,
		publicPath,
		audioLatencyHint,
		askAIEnabled,
		keyboardShortcutsEnabled,
		rspack,
		shouldCache,
		bundlerOverride,
		rspackOverride,
		webpackOverride,
	});

	return {
		urlOrBundle: bundled,
		cleanup: () => RenderInternals.deleteDirectory(bundled),
	};
};

export const bundleOnCli = async ({
	getRenderDefaults,
	fullPath,
	remotionRoot,
	publicDir,
	onProgressCallback,
	indent,
	logLevel,
	onDirectoryCreated,
	quietProgress,
	quietFlag,
	outDir,
	gitSource,
	maxTimelineTracks,
	bufferStateDelayInMilliseconds,
	publicPath,
	audioLatencyHint,
	askAIEnabled,
	keyboardShortcutsEnabled,
	rspack,
	shouldCache,
	bundlerOverride,
	rspackOverride,
	webpackOverride,
}: {
	getRenderDefaults: () => RenderDefaults;
	fullPath: string;
	remotionRoot: string;
	publicDir: string | null;
	onProgressCallback: (params: {
		bundling: BundlingState;
		copying: CopyingState;
	}) => void;
	indent: boolean;
	logLevel: LogLevel;
	onDirectoryCreated: (path: string) => void;
	quietProgress: boolean;
	quietFlag: boolean;
	outDir: string | null;
	gitSource: GitSource | null;
	maxTimelineTracks: number | null;
	bufferStateDelayInMilliseconds: number | null;
	publicPath: string | null;
	audioLatencyHint: AudioContextLatencyCategory | null;
	keyboardShortcutsEnabled: boolean;
	askAIEnabled: boolean;
	rspack: boolean;
	shouldCache: boolean;
	bundlerOverride: BundlerOverrideFn | null;
	rspackOverride: RspackOverrideFn | null;
	webpackOverride: WebpackOverrideFn | null;
}) => {
	const symlinkState: SymbolicLinksState = {
		symlinks: [],
	};

	const onProgress = (progress: number) => {
		bundlingState = {
			progress: progress / 100,
			doneIn: null,
		};
		updateProgress(false);
	};

	let copyingState: CopyingState = {
		bytes: 0,
		doneIn: null,
	};

	let copyStart: number | null = null;

	const updateProgress = (newline: boolean) => {
		bundlingProgress.update(
			makeBundlingAndCopyProgress({
				bundling: bundlingState,
				copying: copyingState,
				symLinks: symlinkState,
			}),
			newline,
		);
		onProgressCallback({
			bundling: bundlingState,
			copying: copyingState,
		});
	};

	const onPublicDirCopyProgress = (bytes: number) => {
		if (copyStart === null) {
			copyStart = Date.now();
		}

		copyingState = {
			bytes,
			doneIn: null,
		};
		updateProgress(false);
	};

	const onSymlinkDetected = (absPath: string) => {
		symlinkState.symlinks.push(absPath);
		updateProgress(false);
	};

	const options: MandatoryBundleInternalsOptions = {
		enableCaching: shouldCache,
		bundlerOverride: bundlerOverride ?? ConfigInternals.getBundlerOverrideFn(),
		rspackOverride: rspackOverride ?? ConfigInternals.getRspackOverrideFn(),
		webpackOverride:
			webpackOverride ?? ConfigInternals.getWebpackOverrideFn() ?? ((f) => f),
		rootDir: remotionRoot,
		publicDir,
		onPublicDirCopyProgress,
		onSymlinkDetected,
		outDir: outDir ?? null,
		publicPath,
		askAIEnabled,
		interactivityEnabled: true,
		keyboardShortcutsEnabled,
		rspack,
		// Ephemeral CLI bundles (render/still/compositions/benchmark) use a temp dir; symlink avoids copying huge public folders. `npx remotion bundle` passes a fixed outDir and keeps deep copy for deployable output.
		symlinkPublicDir: outDir === null,
	};

	const [hash] = await BundlerInternals.getConfig({
		outDir: '',
		entryPoint: fullPath,
		onProgress,
		options,
		resolvedRemotionRoot: remotionRoot,
	});
	const cacheExistedBefore = BundlerInternals.cacheExists(
		remotionRoot,
		'production',
		hash,
	);
	if (cacheExistedBefore !== 'does-not-exist' && !shouldCache) {
		Log.info({indent, logLevel}, '🧹 Cache disabled but found. Deleting... ');
		await BundlerInternals.clearCache(remotionRoot, 'production');
	}

	if (cacheExistedBefore === 'other-exists' && shouldCache) {
		Log.info(
			{indent, logLevel},
			'🧹 Webpack config change detected. Clearing cache... ',
		);
		await BundlerInternals.clearCache(remotionRoot, 'production');
	}

	const bundleStartTime = Date.now();
	const bundlingProgress = createOverwriteableCliOutput({
		quiet: quietProgress || quietFlag,
		cancelSignal: null,
		updatesDontOverwrite: shouldUseNonOverlayingLogger({logLevel}),
		indent,
		logLevel,
	});

	let bundlingState: BundlingState = {
		progress: 0,
		doneIn: null,
	};

	const bundled = await BundlerInternals.internalBundle({
		entryPoint: fullPath,
		onProgress: (progress) => {
			bundlingState = {
				progress: progress / 100,
				doneIn: null,
			};
			updateProgress(false);
		},
		onDirectoryCreated,
		gitSource,
		...options,
		ignoreRegisterRootWarning: false,
		maxTimelineTracks,
		bufferStateDelayInMilliseconds,
		audioLatencyHint,
		renderDefaults: getRenderDefaults(),
	});

	bundlingState = {
		progress: 1,
		doneIn: Date.now() - bundleStartTime,
	};
	Log.verbose({logLevel, indent}, `Bundling done in ${bundlingState.doneIn}ms`);
	copyingState = {
		...copyingState,
		doneIn: copyStart ? Date.now() - copyStart : 0,
	};
	Log.verbose({logLevel, indent}, `Copying done in ${copyingState.doneIn}ms`);
	updateProgress(true);

	Log.verbose({indent, logLevel}, 'Bundled under', bundled);
	const cacheExistedAfter =
		BundlerInternals.cacheExists(remotionRoot, 'production', hash) === 'exists';

	if (cacheExistedAfter) {
		if (
			cacheExistedBefore === 'does-not-exist' ||
			cacheExistedBefore === 'other-exists'
		) {
			Log.info(
				{indent, logLevel},
				'⚡️ Cached bundle. Subsequent renders will be faster.',
			);
		}
	}

	return bundled;
};
