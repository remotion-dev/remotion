import {
	createBrowserCompiler,
	createBrowserDependencyPlugin,
	createBrowserHmrRuntimePlugin,
	createBrowserReactRefreshPlugin,
	getVirtualProjectChanges,
	getVirtualProjectFiles,
	makeBrowserHttpClient,
	normalizeVirtualPath,
	type BrowserCompiler,
	type BrowserCompilerResult,
} from '@remotion/browser-bundler/compiler';
import type {HotMiddlewareMessage} from '@remotion/studio-shared';
import {getStudioEntryPoints} from '@remotion/studio-shared/studio-entry-points';
import {BROWSER_STUDIO_TRANSFORMERS_PACKAGE} from './browser-studio-import-map';
import {compileBrowserStudioConfig} from './compile-browser-studio-config';
import {browserStudioDependencyVersions} from './dependency-versions';
import {studioRenderEntryExternal} from './dev/studio-render-entry-external';
import type {
	BrowserStudioCompileInput,
	BrowserStudioConfigRequest,
	BrowserStudioRemotionPackageSource,
	BrowserStudioDependencyResolution,
	BrowserStudioError,
	BrowserStudioWorkerCompileRequest,
	BrowserStudioWorkerCompileResponse,
} from './types';
import {
	browserStudioVirtualFilePaths,
	getBrowserStudioVirtualFiles,
} from './virtual-files';
import {
	getBrowserStudioWorkspacePackageExports,
	resolveBrowserStudioRemotionPackage,
} from './workspace-package-exports';

type CompilerSession = {
	remotionPackageSource: BrowserStudioRemotionPackageSource | null;
	compiler: BrowserCompiler;
	initialCompiled: boolean;
	input: BrowserStudioCompileInput;
	lastSuccessfulInput: {hash: string; sourceMutationId: string | null} | null;
	queuedInput: BrowserStudioCompileInput | null;
	resolvedUrls: Record<string, string>;
	resolvedVersions: Record<string, string>;
	running: boolean;
};

let compilerSession: CompilerSession | null = null;

const postResponse = (response: BrowserStudioWorkerCompileResponse) => {
	self.postMessage(response);
};

const browserStudioVendorExternals = {
	mediabunny: 'globalThis.remotion_browserStudioVendor.mediabunny',
	react: 'globalThis.remotion_browserStudioVendor.react',
	'react-dom': 'globalThis.remotion_browserStudioVendor.reactDom',
	'react-dom/client': 'globalThis.remotion_browserStudioVendor.reactDomClient',
	'react/jsx-dev-runtime':
		'globalThis.remotion_browserStudioVendor.reactJsxDevRuntime',
	'react/jsx-runtime':
		'globalThis.remotion_browserStudioVendor.reactJsxRuntime',
	'react-refresh/runtime':
		'globalThis.remotion_browserStudioVendor.reactRefreshRuntime',
	remotion: 'globalThis.remotion_browserStudioVendor.remotion',
	'remotion/no-react':
		'globalThis.remotion_browserStudioVendor.remotionNoReact',
	'remotion/version': 'globalThis.remotion_browserStudioVendor.remotionVersion',
};

const makeBrowserStudioError = (
	error: unknown,
	diagnostics?: string[],
): BrowserStudioError => {
	if (error instanceof Error) {
		return {
			diagnostics,
			message: error.message,
			stack: error.stack,
		};
	}

	return {diagnostics, message: String(error)};
};

const applyDependencyResolution = ({
	name,
	resolution,
	resolvedUrls,
	resolvedVersions,
}: {
	name: string;
	resolution: BrowserStudioDependencyResolution;
	resolvedUrls: Record<string, string>;
	resolvedVersions: Record<string, string>;
}) => {
	if (typeof resolution === 'string' && resolution.startsWith('http')) {
		resolvedUrls[name] = resolution;
		return;
	}

	if (typeof resolution === 'string') {
		resolvedVersions[name] = resolution;
		return;
	}

	if (resolution?.url) {
		resolvedUrls[name] = resolution.url;
		return;
	}

	if (resolution?.version) {
		resolvedVersions[name] = resolution.version;
	}
};

const createCompiler = async ({
	dependencyResolutions,
	project,
	remotionPackageSource,
	useVendorBundle,
}: Extract<BrowserStudioWorkerCompileRequest, {type: 'init'}>) => {
	const resolvedVersions = {...browserStudioDependencyVersions};
	if (remotionPackageSource?.type === 'release') {
		for (const name of Object.keys(resolvedVersions)) {
			if (name === 'remotion' || name.startsWith('@remotion/')) {
				resolvedVersions[name] = remotionPackageSource.version;
			}
		}
	}

	const workspacePackageExports = getBrowserStudioWorkspacePackageExports();
	const resolvedUrls: Record<string, string> = {};
	for (const [name, resolution] of Object.entries(dependencyResolutions)) {
		applyDependencyResolution({
			name,
			resolution,
			resolvedUrls,
			resolvedVersions,
		});
	}

	// Older custom Studio releases do not expose previewBootstrap. Starting their
	// preview entry early still installs their error overlay before user imports.
	const studioBootstrap = useVendorBundle
		? browserStudioVirtualFilePaths.studioBootstrap
		: '@remotion/studio/previewEntry';
	const entryPoints = getStudioEntryPoints({
		environmentSetup: browserStudioVirtualFilePaths.setupEnvironment,
		fastRefreshRuntime: browserStudioVirtualFilePaths.reactRefreshEntry,
		reactScan: null,
		reactShim: browserStudioVirtualFilePaths.reactShim,
		sequenceStackTraces: browserStudioVirtualFilePaths.setupSequenceStackTraces,
		studioBootstrap,
		studioRenderEntry: useVendorBundle
			? browserStudioVirtualFilePaths.studioPreviewEntry
			: '@remotion/studio/previewEntry',
		userDefinedComponent: normalizeVirtualPath(project.entryPoint),
	});
	entryPoints.splice(
		entryPoints.indexOf(studioBootstrap),
		0,
		browserStudioVirtualFilePaths.browserRequireShim,
	);

	const compiler = await createBrowserCompiler({
		project,
		virtualFiles: getBrowserStudioVirtualFiles(),
		onProgress: (progress) =>
			postResponse({type: 'load-progress', ...progress}),
		configure: (rspackBrowser) => ({
			context: normalizeVirtualPath(project.rootDir),
			devtool: 'eval-cheap-module-source-map',
			entry: {bundle: {asyncChunks: false, import: entryPoints}},
			experiments: {
				buildHttp: {
					allowedUris: [
						'https://esm.sh/',
						`${self.location.origin}/`,
						...(remotionPackageSource ? [remotionPackageSource.baseUrl] : []),
					],
					cacheLocation: false,
					httpClient: makeBrowserHttpClient({
						fetchImplementation: fetch,
					}),
				},
			},
			externals: [
				...(useVendorBundle ? [browserStudioVendorExternals] : []),
				({request}, callback) => {
					if (request === BROWSER_STUDIO_TRANSFORMERS_PACKAGE) {
						callback(undefined, request, 'import');
						return;
					}

					callback();
				},
			],
			externalsType: useVendorBundle ? 'var' : undefined,
			mode: 'development',
			module: {
				rules: [
					{parser: {worker: false}, test: /\.[cm]?[jt]sx?$/},
					{
						exclude: [/node_modules/, /__remotion_browser_studio__/],
						test: /\.[jt]sx?$/,
						use: [{loader: 'builtin:react-refresh-loader'}],
					},
					{
						test: /\.tsx?$/,
						use: [
							{
								loader: 'builtin:swc-loader',
								options: {
									env: {targets: 'Chrome >= 111'},
									jsc: {
										parser: {syntax: 'typescript', tsx: true},
										transform: {
											react: {
												development: true,
												refresh: true,
												importSource:
													browserStudioVirtualFilePaths.jsxImportSource,
												runtime: 'automatic',
											},
										},
									},
								},
							},
						],
					},
					{
						exclude: /node_modules/,
						test: /\.jsx?$/,
						use: [
							{
								loader: 'builtin:swc-loader',
								options: {
									env: {targets: 'Chrome >= 111'},
									jsc: {
										parser: {jsx: true, syntax: 'ecmascript'},
										transform: {
											react: {
												development: true,
												refresh: true,
												importSource:
													browserStudioVirtualFilePaths.jsxImportSource,
												runtime: 'automatic',
											},
										},
									},
								},
							},
						],
					},
				],
			},
			optimization: {runtimeChunk: false, splitChunks: false},
			output: {
				chunkFilename: '[name].js',
				chunkFormat: 'array-push',
				chunkLoading: 'jsonp',
				filename: 'bundle.js',
				hashFunction: 'xxhash64',
				path: '/dist',
				publicPath: '/__remotion_browser_studio_hmr__/',
			},
			plugins: [
				createBrowserReactRefreshPlugin({
					rspack: rspackBrowser,
					refreshRuntime: browserStudioVirtualFilePaths.reactRefreshRuntime,
					refreshUtils: browserStudioVirtualFilePaths.reactRefreshUtils,
				}),
				createBrowserDependencyPlugin({
					rspack: rspackBrowser,
					development: true,
					external: studioRenderEntryExternal,
					resolvedUrls,
					resolvedVersions,
					resolvePackage: (request) =>
						resolveBrowserStudioRemotionPackage({
							packages: workspacePackageExports,
							request,
							source: remotionPackageSource,
						}),
				}),
				new rspackBrowser.HotModuleReplacementPlugin(),
				createBrowserHmrRuntimePlugin({
					rspack: rspackBrowser,
					bridgeName: 'remotion_browserStudioHmr',
				}),
				new rspackBrowser.optimize.LimitChunkCountPlugin({maxChunks: 1}),
			],
			resolve: {extensions: ['.tsx', '.ts', '.jsx', '.js', '.json']},
		}),
	});

	return {
		compiler,
		resolvedUrls,
		resolvedVersions,
	};
};

const makeHmrEvent = (
	result: BrowserCompilerResult,
	sourceMutationId: string | null,
): HotMiddlewareMessage => ({
	action: 'built',
	errors: result.errors,
	hash: result.hash,
	modules: result.modules,
	name: '',
	sourceMutationId: result.errors.length === 0 ? sourceMutationId : null,
	time: result.time,
	warnings: result.warnings,
});

const applyProjectUpdate = (
	session: CompilerSession,
	input: BrowserStudioCompileInput,
) => {
	const previous = session.input;
	session.input = input;
	if (previous.project !== input.project) {
		const {modified, removed} = getVirtualProjectChanges({
			previous: getVirtualProjectFiles(previous.project),
			next: getVirtualProjectFiles(input.project),
		});
		if (modified.length > 0 || removed.length > 0) {
			return true;
		}
	}

	const compiled = session.lastSuccessfulInput;
	if (
		compiled &&
		input.sourceMutationId &&
		input.sourceMutationId !== compiled.sourceMutationId
	) {
		postResponse({
			type: 'hmr-update',
			assets: null,
			hmrEvent: {
				action: 'project-unchanged',
				hash: compiled.hash,
				previousMutationId: compiled.sourceMutationId,
				sourceMutationId: input.sourceMutationId,
			},
			warnings: [],
		});
		compiled.sourceMutationId = input.sourceMutationId;
	}

	return false;
};

const runCompilation = async (session: CompilerSession) => {
	if (session.running) {
		return;
	}

	session.running = true;
	session.lastSuccessfulInput = null;
	const {project, sourceMutationId} = session.input;
	const outcome = await session.compiler.compile(project).then(
		(compilation) => ({type: 'success' as const, result: compilation}),
		(error: unknown) => ({
			type: 'error' as const,
			error: makeBrowserStudioError(error),
		}),
	);
	if (compilerSession !== session) {
		return;
	}

	session.running = false;
	const {queuedInput} = session;
	session.queuedInput = null;
	const runQueuedProject = () => {
		if (!queuedInput || !applyProjectUpdate(session, queuedInput)) {
			return false;
		}

		if (session.initialCompiled) {
			postResponse({type: 'building'});
		}

		runCompilation(session);
		return true;
	};

	if (outcome.type === 'error') {
		if (!runQueuedProject()) {
			postResponse({error: outcome.error, type: 'error'});
		}

		return;
	}

	const {result} = outcome;
	if (
		result.hash &&
		result.errors.length === 0 &&
		(session.initialCompiled || result.bundle !== null)
	) {
		session.lastSuccessfulInput = {
			hash: result.hash,
			sourceMutationId: sourceMutationId ?? null,
		};
	}

	if (!session.initialCompiled) {
		if (result.bundle === null) {
			if (!runQueuedProject()) {
				postResponse({
					error: makeBrowserStudioError(
						'Rspack compilation failed',
						result.errors,
					),
					type: 'error',
				});
			}

			return;
		}

		session.initialCompiled = true;
		postResponse({
			bundle: result.bundle,
			type: 'initial-compiled',
			warnings: result.warnings,
		});
		runQueuedProject();
		return;
	}

	postResponse({
		assets: result.assets.filter((asset) =>
			asset.name.includes('.hot-update.'),
		),
		hmrEvent: makeHmrEvent(result, sourceMutationId),
		type: 'hmr-update',
		warnings: result.warnings,
	});
	runQueuedProject();
};

const startCompiler = async (
	request: Extract<BrowserStudioWorkerCompileRequest, {type: 'init'}>,
) => {
	if (compilerSession) {
		const previous = compilerSession;
		compilerSession = null;
		await previous.compiler.dispose();
	}

	const {compiler, resolvedUrls, resolvedVersions} =
		await createCompiler(request);
	const session: CompilerSession = {
		remotionPackageSource: request.remotionPackageSource,
		compiler,
		initialCompiled: false,
		input: {
			project: request.project,
			sourceMutationId: request.sourceMutationId,
		},
		lastSuccessfulInput: null,
		queuedInput: null,
		resolvedUrls,
		resolvedVersions,
		running: false,
	};
	compilerSession = session;
	runCompilation(session);
};

const updateProject = (
	request: Exclude<BrowserStudioWorkerCompileRequest, {type: 'init'}>,
) => {
	if (!compilerSession) {
		throw new Error('Cannot update remotion.new before initializing it');
	}

	if (request.type === 'update-project') {
		for (const [name, resolution] of Object.entries(
			request.dependencyResolutions,
		)) {
			applyDependencyResolution({
				name,
				resolution,
				resolvedUrls: compilerSession.resolvedUrls,
				resolvedVersions: compilerSession.resolvedVersions,
			});
		}
	}

	const input = {
		project:
			request.type === 'update-project'
				? request.project
				: (compilerSession.queuedInput ?? compilerSession.input).project,
		sourceMutationId: request.sourceMutationId,
	};
	if (compilerSession.running) {
		compilerSession.queuedInput = input;
		return;
	}

	if (!applyProjectUpdate(compilerSession, input)) {
		return;
	}

	if (compilerSession.initialCompiled) {
		postResponse({type: 'building'});
	}

	runCompilation(compilerSession);
};

let messages: Promise<void> = Promise.resolve();

self.addEventListener(
	'message',
	(
		event: MessageEvent<
			BrowserStudioWorkerCompileRequest | BrowserStudioConfigRequest
		>,
	) => {
		messages = messages.then(async () => {
			if (event.data.type === 'compile-config') {
				const {port, contents} = event.data;
				try {
					if (!compilerSession) {
						throw new Error('Browser Studio is not initialized.');
					}

					const {resolvedUrls, resolvedVersions, remotionPackageSource, input} =
						compilerSession;
					port.postMessage(
						await compileBrowserStudioConfig({
							contents,
							rootDir: input.project.rootDir,
							resolvedUrls,
							resolvedVersions,
							remotionPackageSource,
						}),
					);
				} catch (err) {
					port.postMessage({
						error: err instanceof Error ? err.message : String(err),
					});
				} finally {
					port.close();
				}

				return;
			}

			try {
				if (event.data.type === 'init') {
					await startCompiler(event.data);
					return;
				}

				updateProject(event.data);
			} catch (error) {
				postResponse({error: makeBrowserStudioError(error), type: 'error'});
			}
		});
	},
);

export type {BrowserStudioWorkerCompileResponse};
