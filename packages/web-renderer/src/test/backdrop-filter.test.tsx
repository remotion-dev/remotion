import '../symbol-dispose';
import {expect, test, vi} from 'vitest';
import {server} from 'vitest/browser';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectNativePixels} from './expect-native-pixels';
import {
	backdropFilter,
	borderedBackdrop,
	backdropFilterCases,
	colorBackdropCases,
	roundedBackdropCases,
	filteredParent,
} from './fixtures/backdrop-filter';
import {compareNativePixels, countNativePixels} from './native-reference';
import {testCompositions} from './utils';

const scenes = [
	...backdropFilterCases,
	...roundedBackdropCases,
	...colorBackdropCases,
];

test.runIf(server.browser === 'chromium').for([
	{card: true, name: 'backdrop filters on cards and inside a filtered parent'},
	{
		card: false,
		name: 'backdrop blurs, color filters and chains on crossed bars',
	},
])('matches $name', async ({card}) => {
	const cases = scenes
		.filter((scene) => scene.mode.startsWith('card') === card)
		.flatMap((scene) => {
			expect(CSS.supports('backdrop-filter', scene.filter)).toBe(true);
			const composition = backdropFilter({scene, enabled: true});
			// The panel on the crossed bars ends at (148, 102).
			const viewport = card
				? composition
				: {...composition, width: 150, height: 104};
			return (scene.mode === 'visibility' ? [0, 1] : [0]).map((frame) => ({
				composition: viewport,
				frame,
			}));
		});
	await expectNativePixels({
		columns: card ? 3 : 5,
		cases: card ? [...cases, {composition: filteredParent, frame: 0}] : cases,
	});
});

test.runIf(server.browser === 'chromium')(
	'paints uniform solid borders over rounded backdrop filters',
	async () => {
		await testCompositions({
			testId: 'rounded-backdrop-borders',
			scale: null,
			columns: 4,
			cases: Array.from(
				{length: borderedBackdrop.durationInFrames},
				(_, frame) => ({composition: borderedBackdrop, frame}),
			),
		});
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
