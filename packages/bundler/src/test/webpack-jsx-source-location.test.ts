import {expect, test} from 'bun:test';
import path from 'node:path';
import webpack from 'webpack';
import {webpackConfig} from '../webpack-config';

const entry = require.resolve('./fixtures/jsx-source-location.tsx');

test.each(['development', 'production'] as const)(
	'Webpack emits JSX source locations only in development (%s)',
	async (environment) => {
		const [, config] = await webpackConfig({
			entry,
			userDefinedComponent: entry,
			outDir: null,
			environment,
			bundlerOverride: (configuration) => configuration,
			webpackOverride: (configuration) => configuration,
			enableCaching: false,
			remotionRoot: path.resolve(__dirname, '../../../..'),
			poll: null,
			extraPlugins: [],
		});

		const code = await new Promise<string>((resolve, reject) => {
			webpack(
				{
					...config,
					entry,
					devtool: false,
					externals: ['react/jsx-dev-runtime', 'react/jsx-runtime'],
					plugins: [
						...(config.plugins ?? []),
						{
							apply(compiler) {
								compiler.hooks.shouldEmit.tap(
									'ReadBundleInMemory',
									() => false,
								);
							},
						},
					],
				},
				(error, stats) => {
					if (error || !stats || stats.hasErrors()) {
						reject(error ?? new Error(stats?.toString({errors: true})));
						return;
					}

					const bundle = stats.compilation.getAsset('bundle.js');
					if (!bundle) {
						reject(new Error('Webpack did not generate bundle.js'));
						return;
					}

					resolve(bundle.source.source().toString());
				},
			);
		});

		if (environment === 'development') {
			expect(code).toContain('react/jsx-dev-runtime');
			expect(code).toMatch(
				/fileName: "[^"]+jsx-source-location\.tsx",\s+lineNumber: 1,\s+columnNumber: 24/,
			);
		} else {
			expect(code).toContain('react/jsx-runtime');
			expect(code).not.toContain('react/jsx-dev-runtime');
			expect(code).not.toContain('lineNumber:');
		}
	},
);
