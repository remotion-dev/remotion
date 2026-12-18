import '../symbol-dispose';
import {expect, test, vi} from 'vitest';
import {server} from 'vitest/browser';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {renderStillOnWeb} from '../render-still-on-web';
import {
	backdropFilter,
	backdropFilterCases,
	colorBackdropCases,
	roundedBackdropCases,
	filteredParent,
} from './fixtures/backdrop-filter';
import {
	captureNativeReference,
	compareNativePixels,
	countNativePixels,
} from './native-reference';

for (const scene of [
	...backdropFilterCases,
	...roundedBackdropCases,
	...colorBackdropCases,
]) {
	for (const frame of [0, 1]) {
		test.runIf(server.browser === 'chromium')(
			`matches native ${scene.mode} backdrop filtering at frame ${frame}`,
			async () => {
				expect(
					CSS.supports('backdrop-filter', scene.filter) ||
						CSS.supports('-webkit-backdrop-filter', scene.filter),
				).toBe(true);
				const composition = backdropFilter({scene, enabled: true});
				const reference = await captureNativeReference(composition, frame, {
					omitBackground: false,
				});
				const control = await captureNativeReference(
					backdropFilter({scene, enabled: false}),
					frame,
					{omitBackground: false},
				);
				const actual = await (
					await renderStillOnWeb({
						composition,
						frame,
						inputProps: {},
						licenseKey: 'free-license',
						allowHtmlInCanvas: false,
					})
				).blob({format: 'png'});
				const differentFromControl = await countNativePixels(
					control,
					reference,
				);
				const comparison = await compareNativePixels(reference, actual);
				if (scene.mode === 'visibility' && frame === 0) {
					expect(differentFromControl.mismatchedPixels).toBe(0);
				} else {
					expect(differentFromControl.mismatchedPixels).toBeGreaterThan(0);
				}

				expect(comparison.mismatchedPixels).toBe(0);
			},
		);
	}
}

// An otherwise empty filtered parent establishes a backdrop root. The
// panel cannot sample the stripes outside it or apply brightness to them.
test.runIf(server.browser === 'chromium')(
	'keeps the backdrop inside a filtered parent',
	async () => {
		const composition = filteredParent;
		const reference = await captureNativeReference(composition, 0, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition,
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps both blur and brightness when a backdrop exceeds the texture limit',
	async () => {
		const render = async (mode: 'crossBlurNormal' | 'crossBlurLarge') => {
			const scene = colorBackdropCases.find((c) => c.mode === mode)!;
			return (
				await renderStillOnWeb({
					composition: backdropFilter({scene, enabled: true}),
					frame: 0,
					inputProps: {},
					licenseKey: 'free-license',
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		};

		const blur = await render('crossBlurNormal');
		const {getContext} = OffscreenCanvas.prototype;
		const disabled = vi
			.spyOn(OffscreenCanvas.prototype, 'getContext')
			.mockImplementation(function (
				this: OffscreenCanvas,
				...args: Parameters<typeof getContext>
			) {
				if (String(args[0]) === 'webgl') return null;
				return getContext.apply(this, args);
			});
		let expected: Blob;
		try {
			expected = await render('crossBlurLarge');
		} finally {
			disabled.mockRestore();
		}

		expect(
			(await countNativePixels(blur, expected)).mismatchedPixels,
		).toBeGreaterThan(0);
		const {getParameter} = WebGLRenderingContext.prototype;
		let limited = false;
		const limit = vi
			.spyOn(WebGLRenderingContext.prototype, 'getParameter')
			.mockImplementation(function (this: WebGLRenderingContext, key: number) {
				if (key === this.MAX_TEXTURE_SIZE) {
					limited = true;
					return 16;
				}

				return getParameter.call(this, key);
			});
		try {
			const actual = await render('crossBlurLarge');
			expect(limited).toBe(!hasHardImageEdges());
			expect(
				(await compareNativePixels(expected, actual)).mismatchedPixels,
			).toBe(0);
		} finally {
			limit.mockRestore();
		}
	},
);
