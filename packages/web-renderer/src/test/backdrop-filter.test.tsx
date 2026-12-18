import '../symbol-dispose';
import {expect, test, vi} from 'vitest';
import {server} from 'vitest/browser';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectNativePixels} from './expect-native-pixels';
import {
	backdropFilter,
	backdropFilterCases,
	colorBackdropCases,
	roundedBackdropCases,
	filteredParent,
} from './fixtures/backdrop-filter';
import {compareNativePixels, countNativePixels} from './native-reference';

test.runIf(server.browser === 'chromium').for([
	{
		name: 'rectangular, rounded, tinted and hidden backdrop blurs',
		columns: 5,
		scenes: [...backdropFilterCases, ...roundedBackdropCases],
	},
	{
		name: 'backdrop color filters and chains',
		columns: 4,
		scenes: colorBackdropCases,
	},
])('matches $name', async ({scenes, columns}) => {
	const cases = scenes.flatMap((scene) => {
		expect(CSS.supports('backdrop-filter', scene.filter)).toBe(true);
		// Only the visibility fixture changes between frames.
		const composition = {
			...backdropFilter({scene, enabled: true}),
			width: 180,
			height: 120,
		};
		return (scene.mode === 'visibility' ? [0, 1] : [0]).map((frame) => ({
			composition,
			frame,
		}));
	});
	await expectNativePixels({columns, cases});
});

// An otherwise empty filtered parent establishes a backdrop root. The
// panel cannot sample the stripes outside it or apply brightness to them.
test.runIf(server.browser === 'chromium')(
	'keeps the backdrop inside a filtered parent',
	async () => {
		await expectNativePixels({composition: filteredParent, frame: 0, scale: 1});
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
