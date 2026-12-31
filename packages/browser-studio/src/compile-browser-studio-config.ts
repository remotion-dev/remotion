import {
	createBrowserDependencyPlugin,
	makeBrowserHttpClient,
	normalizeVirtualPath,
} from '@remotion/browser-bundler/compiler';
import type {Stats} from '@rspack/browser';
import type {
	BrowserStudioConfigResult,
	BrowserStudioRemotionPackageSource,
} from './types';
import {
	getBrowserStudioWorkspacePackageExports,
	resolveBrowserStudioRemotionPackage,
} from './workspace-package-exports';

export const compileBrowserStudioConfig = async ({
	contents,
	rootDir,
	resolvedUrls,
	resolvedVersions,
	remotionPackageSource,
}: {
	contents: string;
	rootDir: string;
	resolvedUrls: Record<string, string>;
	resolvedVersions: Record<string, string>;
	remotionPackageSource: BrowserStudioRemotionPackageSource | null;
}): Promise<BrowserStudioConfigResult> => {
	const rspack = await import('@rspack/browser');
	const {volume} = rspack.builtinMemFs;
	const context = normalizeVirtualPath(rootDir).replace(/\/$/, '') || '/';
	const entry = `${context}/.remotion-config-${crypto.randomUUID()}.ts`;
	const output = '/__remotion_browser_studio_config__';
	const packages = getBrowserStudioWorkspacePackageExports();
	const signal = AbortSignal.timeout(25000);

	// Rspack's WASM filesystem is shared across compilers in a worker.
	// Stage the candidate next to the real config so relative imports resolve.
	volume.writeFileSync(entry, contents);
	try {
		const stats = await new Promise<Stats>((resolve, reject) => {
			rspack.rspack(
				{
					context,
					entry: {config: {asyncChunks: false, import: [entry]}},
					mode: 'development',
					target: 'webworker',
					devtool: false,
					externals: {'@remotion/cli/config': 'var globalThis.remotionConfig'},
					experiments: {
						buildHttp: {
							allowedUris: [
								'https://esm.sh/',
								`${self.location.origin}/`,
								...(remotionPackageSource
									? [remotionPackageSource.baseUrl]
									: []),
							],
							cacheLocation: false,
							httpClient: makeBrowserHttpClient({
								fetchImplementation: (url, init) =>
									fetch(url, {...init, signal}),
							}),
						},
					},
					module: {
						rules: [false, true].map((tsx) => ({
							test: tsx ? /\.[jt]sx$/ : /\.[cm]?[jt]s$/,
							parser: {worker: false},
							use: [
								{
									loader: 'builtin:swc-loader',
									options: {
										jsc: {
											target: 'es2022',
											parser: {syntax: 'typescript', tsx},
											transform: {react: {runtime: 'automatic'}},
										},
									},
								},
							],
						})),
					},
					output: {
						path: output,
						filename: 'config.js',
						publicPath: '',
						library: {name: 'remotionConfigEntry', type: 'var'},
					},
					resolve: {
						extensions: ['.ts', '.tsx', '.js', '.jsx', '.json', '.mjs', '.mts'],
					},
					plugins: [
						createBrowserDependencyPlugin({
							rspack,
							development: true,
							external: [],
							resolvedUrls,
							resolvedVersions,
							resolvePackage: (request) =>
								resolveBrowserStudioRemotionPackage({
									packages,
									request,
									source: remotionPackageSource,
								}),
						}),
						new rspack.optimize.LimitChunkCountPlugin({maxChunks: 1}),
					],
				},
				(error, compilationStats) => {
					if (error || !compilationStats) {
						reject(
							error ?? new Error('Could not compile the Remotion config.'),
						);
						return;
					}

					resolve(compilationStats);
				},
			);
		});
		if (stats.hasErrors()) {
			return {error: stats.toString({all: false, errors: true})};
		}

		const asset = stats.compilation.getAsset('config.js');
		if (!asset) {
			throw new Error('Rspack did not generate a config bundle.');
		}

		return {
			bundle: String(asset.source.source()),
			dependencies: [...stats.compilation.fileDependencies].filter(
				(path) => path !== entry && path.startsWith(`${context}/`),
			),
		};
	} finally {
		volume.unlinkSync(entry);
	}
};
