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
	path,
	resolvedUrls,
	resolvedVersions,
	remotionPackageSource,
}: {
	contents: string;
	path: string;
	resolvedUrls: Record<string, string>;
	resolvedVersions: Record<string, string>;
	remotionPackageSource: BrowserStudioRemotionPackageSource | null;
}): Promise<BrowserStudioConfigResult> => {
	const rspack = await import('@rspack/browser');
	const {volume} = rspack.builtinMemFs;
	const configPath = normalizeVirtualPath(path);
	const root = configPath.slice(0, configPath.lastIndexOf('/'));
	const filename = configPath.slice(root.length + 1);
	const entryName = `.remotion-config-${crypto.randomUUID()}.ts`;
	const entry = `${root}/${entryName}`;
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
					context: root || '/',
					entry: {config: {asyncChunks: false, import: [entry]}},
					mode: 'development',
					target: 'webworker',
					devtool: false,
					// Bundler overrides are ignored in the browser. Resolving their
					// Node-only dependencies can crash the shared Rspack worker.
					externals: {
						'@remotion/cli/config': 'var globalThis.remotionConfig',
						'@remotion/bundler': 'var ({})',
						'@remotion/skia/enable': 'var ({enableSkia: config => config})',
						'@remotion/tailwind': 'var ({enableTailwind: config => config})',
						'@remotion/tailwind-v4': 'var ({enableTailwind: config => config})',
						'@tailwindcss/webpack': 'var ({})',
					},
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
		const dependencies = [
			...stats.compilation.fileDependencies,
			...stats.compilation.missingDependencies,
		].filter((file) => file !== entry && file.startsWith(`${root}/`));
		if (stats.hasErrors()) {
			return {
				error: stats
					.toString({all: false, errors: true})
					.replaceAll(entryName, filename),
				dependencies,
			};
		}

		const asset = stats.compilation.getAsset('config.js');
		if (!asset) {
			throw new Error('Rspack did not generate a config bundle.');
		}

		return {
			bundle: String(asset.source.source()),
			dependencies,
		};
	} finally {
		volume.unlinkSync(entry);
	}
};
