import {buildPackage} from '../.monorepo/builder';

await Bun.build({
	entrypoints: ['src/cli/cli-metadata.ts'],
	external: ['@remotion/renderer/client'],
	outdir: 'dist/esm',
	naming: 'cli-metadata.mjs',
	target: 'browser',
	format: 'esm',
	throw: true,
});

await buildPackage({
	formats: {
		cjs: 'use-compiler-output',
		esm: 'build',
	},
	external: 'dependencies',
	entrypoints: [
		{
			path: 'src/index.ts',
			target: 'node',
		},
		{
			path: 'src/client.ts',
			target: 'node',
		},
		{
			path: 'src/policies.ts',
			target: 'node',
		},
	],
});
