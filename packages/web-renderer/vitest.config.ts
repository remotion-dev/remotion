import {readFileSync} from 'node:fs';
import {availableParallelism, release} from 'node:os';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import {playwright} from '@vitest/browser-playwright';
import {defineConfig} from 'vitest/config';
import {compareNativePngs} from './src/test/compare-native-png';

type Truthy<T> = T extends false | '' | 0 | null | undefined ? never : T;

function truthy<T>(value: T): value is Truthy<T> {
	return Boolean(value);
}

export default defineConfig({
	define: {
		'process.env.REMOTION_TEST_DARWIN_MAJOR': JSON.stringify(
			process.platform === 'darwin' ? release().split('.')[0] : '',
		),
	},
	test: {
		include: ['src/test/**/*.test.{ts,tsx}'],
		reporters: [
			'default',
			{
				onTestRunEnd(modules) {
					// Track work per browser. Elapsed time varies with runner load and GPU.
					for (const browser of new Set(modules.map((m) => m.project.name))) {
						let captures = 0;
						let pixels = 0;
						const files = modules.filter((m) => m.project.name === browser);
						for (const file of files) {
							const usage = file.meta().nativeReference;
							captures += usage?.captures ?? 0;
							pixels += usage?.pixels ?? 0;
						}

						const overBudget = captures > 300 || pixels > 50_000_000;
						if (!process.env.CI && !overBudget) continue;

						const slowest = files
							.sort((a, b) => b.diagnostic().duration - a.diagnostic().duration)
							.slice(0, 5)
							.map((file) => {
								const seconds = (file.diagnostic().duration / 1000).toFixed(1);
								return `${file.relativeModuleId}  ${seconds}s  ${file.meta().nativeReference?.captures ?? 0} native screenshots`;
							});
						console.log(
							[
								`${browser}: ${captures} native screenshots, ${(pixels / 1e6).toFixed(1)} MP. Slowest files:`,
								...slowest,
							].join('\n'),
						);
						if (overBudget) {
							console.error(
								'The web renderer budget is 300 native screenshots and 50 million reference pixels per browser. Combine related cases or trim redundant frames and scales.',
							);
							process.exitCode = 1;
						}
					}
				},
			},
		],
		maxWorkers: process.env.CI
			? Math.min(2, Math.max(1, Math.floor(availableParallelism() / 2)))
			: 5,
		browser: {
			enabled: true,
			commands: {
				compareNativePngs: (
					_context,
					reference: string,
					actual: string,
					createDiff: boolean,
				) => compareNativePngs(reference, actual, createDiff),
			},
			provider: playwright(),
			instances: [
				{
					browser: 'chromium',
					provider: playwright({
						launchOptions: {
							channel: 'chrome',
							// Avoid waiting for idle periods to encode canvas PNGs in headless Chrome.
							args: ['--enable-blink-features=NoIdleEncodingForWebTests'],
						},
						actionTimeout: 5_000,
					}),
					viewport: {width: 1280, height: 720},
				} as const,
				{
					browser: 'firefox',
					viewport: {width: 1280, height: 720},
				} as const,
				{
					browser: 'webkit',
					viewport: {width: 1280, height: 720},
				} as const,
			].filter(truthy),
			headless: true,
			screenshotFailures: false,
		},
	},
	esbuild: {
		target: 'es2022',
	},
	plugins: [
		react(),
		{
			name: 'cors-image-fixture',
			configureServer(server) {
				server.middlewares.use((request, response, next) => {
					if (
						request.url?.startsWith(
							'/mask-linear-gradient(red,blue).png?slow-background',
						)
					) {
						setTimeout(next, 500);
						return;
					}

					if (request.url === '/1.jpg?cors-denied') {
						response.setHeader(
							'X-Test-Local-Address',
							request.socket.localAddress!,
						);
						response.removeHeader('Access-Control-Allow-Origin');
						response.setHeader('Content-Type', 'image/jpeg');
						response.end(
							readFileSync(
								path.join(__dirname, '..', 'example-videos', 'videos', '1.jpg'),
							),
						);
						return;
					}

					next();
				});
			},
		},
	],
	publicDir: path.join(__dirname, '..', 'example-videos', 'videos'),
});
