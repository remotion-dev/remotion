import {playwright} from '@vitest/browser-playwright';
import {defineConfig} from 'vitest/config';
import base from './vitest.config';

// Run with Chrome 157+ to exercise both DOM and nested native capture:
// REMOTION_CHROME_EXECUTABLE=/path/to/chrome bunx vitest --run --config vitest.html-in-canvas.config.ts
export default defineConfig({
	...base,
	// This suite only scans the native fixtures. Reusing its dependency cache
	// in the full suite can reload React when Vite discovers Three.js.
	cacheDir: 'node_modules/.vite/html-in-canvas',
	test: {
		...base.test,
		include: ['src/test/html-in-canvas.test.tsx'],
		browser: {
			...base.test?.browser,
			instances: [
				{
					browser: 'chromium',
					provider: playwright({
						launchOptions: {
							...(process.env.REMOTION_CHROME_EXECUTABLE
								? {executablePath: process.env.REMOTION_CHROME_EXECUTABLE}
								: {channel: 'chrome'}),
							args: [
								'--enable-features=CanvasDrawElement',
								'--enable-blink-features=CanvasDrawElement,NoIdleEncodingForWebTests',
								'--enable-unsafe-webgpu',
								'--use-gl=angle',
								process.platform === 'darwin'
									? '--use-angle=metal'
									: '--use-angle=swiftshader',
							],
						},
					}),
					viewport: {width: 1280, height: 720},
				},
			],
		},
	},
});
