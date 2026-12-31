import {createHash} from 'node:crypto';
import {readFileSync, realpathSync} from 'node:fs';
import path from 'node:path';
import ReactDOM from 'react-dom';
import {NoReactInternals} from 'remotion/no-react';
import type {BundlerName} from './override-types';
import {jsonStringifyWithCircularReferences} from './stringify-with-circular-references';
import {getWebpackCacheDir, getWebpackCacheName} from './webpack-cache';

if (!ReactDOM?.version) {
	throw new Error('Could not find "react-dom" package. Did you install it?');
}

const reactDomVersion = ReactDOM.version.split('.')[0];
if (reactDomVersion === '0') {
	throw new Error(
		`Version ${reactDomVersion} of "react-dom" is not supported by Remotion`,
	);
}

export const shouldUseReactDomClient =
	NoReactInternals.ENABLE_V5_BREAKING_CHANGES
		? true
		: parseInt(reactDomVersion, 10) >= 18;

// Remove once https://github.com/huggingface/transformers.js/issues/1759 is resolved.
export const transformersImportMetaWarning = {
	module:
		/[\\/]@huggingface[\\/]transformers[\\/]dist[\\/]transformers\.web\.js$/,
	message:
		/Accessing import\.meta directly is unsupported|'import\.meta' cannot be used as a standalone expression/,
};

export const getResolveConfig = () => ({
	extensions: ['.ts', '.tsx', '.web.js', '.js', '.jsx', '.mjs', '.cjs'],
	alias: {
		// Only one version of react
		'react/jsx-runtime': require.resolve('react/jsx-runtime'),
		'react/jsx-dev-runtime': require.resolve('react/jsx-dev-runtime'),
		react: require.resolve('react'),
		// Needed to not fail on this: https://github.com/remotion-dev/remotion/issues/5045
		'remotion/no-react': path.resolve(
			require.resolve('remotion'),
			'..',
			'..',
			'esm',
			'no-react.mjs',
		),
		'remotion/version': path.resolve(
			require.resolve('remotion'),
			'..',
			'..',
			'esm',
			'version.mjs',
		),
		remotion: path.resolve(
			require.resolve('remotion'),
			'..',
			'..',
			'esm',
			'index.mjs',
		),

		// Studio entry points are also passed to the bundler as resolved CJS paths.
		// Route both those paths and package imports through the same ESM build.
		...Object.fromEntries(
			[
				'@remotion/studio',
				'@remotion/studio/internals',
				'@remotion/studio/previewBootstrap',
				'@remotion/studio/previewEntry',
				'@remotion/studio/renderEntry',
			].flatMap((specifier) => {
				const commonJsPath = require.resolve(specifier);
				const esmPath = path.join(
					path.dirname(commonJsPath),
					'esm',
					path.basename(commonJsPath, '.js') + '.mjs',
				);
				return [
					[`${specifier}$`, esmPath],
					[commonJsPath, esmPath],
				];
			}),
		),
		[path.join(
			require.resolve('@remotion/timeline-utils'),
			'..',
			'audio-waveform-worker.mjs',
		)]: path.join(
			require.resolve('@remotion/timeline-utils'),
			'..',
			'esm',
			'audio-waveform-worker.mjs',
		),
		'react-dom/client': shouldUseReactDomClient
			? require.resolve('react-dom/client')
			: require.resolve('react-dom'),
	},
});

export const getOutputConfig = (environment: 'development' | 'production') => ({
	hashFunction: 'xxhash64' as const,
	filename: NoReactInternals.bundleName,
	devtoolModuleFilenameTemplate: '[resource-path]',
	assetModuleFilename:
		environment === 'development' ? '[path][name][ext]' : '[hash][ext]',
});

export const getBaseConfig = (
	environment: 'development' | 'production',
	poll: number | null,
	bundler: BundlerName,
) => {
	const isBun = typeof Bun !== 'undefined';
	const lazyCompilation =
		isBun || environment === 'production' ? false : {entries: false};

	return {
		optimization: {
			minimize: false,
		},
		...(bundler === 'rspack'
			? {lazyCompilation}
			: {experiments: {lazyCompilation}}),
		watchOptions: {
			poll: poll ?? undefined,
			aggregateTimeout: 0,
			ignored: /(?:^|[\\/])(?:\.git|\.turbo|node_modules)[\\/]/,
		},
		// Higher source map quality in development to power line numbers for stack traces
		devtool:
			environment === 'development'
				? ('source-map' as const)
				: ('cheap-module-source-map' as const),
	};
};

const getStudioLocaleRules = (environment: 'development' | 'production') => {
	if (environment !== 'development') {
		return [];
	}

	const loader = require.resolve('../studio-locale/translate.cjs');
	const catalog = require.resolve('../studio-locale/zh-CN.json');
	return [
		{
			test: /\.mjs$/,
			include: [
				path.join(
					path.dirname(realpathSync(require.resolve('@remotion/studio'))),
					'esm',
				) + path.sep,
				path.resolve(
					realpathSync(require.resolve('remotion')),
					'..',
					'..',
					'esm',
				) + path.sep,
				path.join(
					path.dirname(
						realpathSync(require.resolve('@remotion/studio-shared')),
					),
					'esm',
					'index.mjs',
				),
			],
			enforce: 'pre' as const,
			loader,
			options: {
				version: createHash('sha256')
					.update(readFileSync(loader, 'utf8'))
					.update(readFileSync(catalog, 'utf8'))
					.digest('hex'),
			},
		},
	];
};

export const getSharedModuleRules = (
	environment: 'development' | 'production',
) => [
	...getStudioLocaleRules(environment),
	{
		test: /\.css$/i,
		use: [
			require.resolve('style-loader'),
			{
				loader: require.resolve('css-loader'),
				options: {
					modules: {
						auto: true,
						namedExport: false,
					},
				},
			},
		],
		type: 'javascript/auto' as const,
	},
	{
		test: /\.(png|svg|jpg|jpeg|jxl|webp|gif|bmp|webm|mp4|mov|mp3|m4a|wav|aac)$/,
		type: 'asset/resource' as const,
	},
	{
		test: /\.(woff(2)?|otf|ttf|eot)(\?v=\d+\.\d+\.\d+)?$/,
		type: 'asset/resource' as const,
	},
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const computeHashAndFinalConfig = <T extends {output?: any}>(
	conf: T,
	options: {
		bundler: BundlerName;
		enableCaching: boolean;
		environment: 'development' | 'production';
		outDir: string | null;
		remotionRoot: string;
	},
): [string, T] => {
	const hash = createHash('md5')
		.update(jsonStringifyWithCircularReferences(conf))
		.digest('hex');
	return [
		hash,
		{
			...conf,
			cache: options.enableCaching
				? {
						type: options.bundler === 'rspack' ? 'persistent' : 'filesystem',
						name: getWebpackCacheName(options.environment, hash),
						version: hash,
						...(options.bundler === 'rspack'
							? {
									storage: {
										type: 'filesystem',
										directory: getWebpackCacheDir(options.remotionRoot),
									},
								}
							: {}),
					}
				: false,
			output: {
				...conf.output,
				...(options.outDir ? {path: options.outDir} : {}),
			},
			context: options.remotionRoot,
		},
	];
};
