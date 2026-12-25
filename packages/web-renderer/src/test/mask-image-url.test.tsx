import {AbsoluteFill} from 'remotion';
import {expect, test, vi} from 'vitest';
import {page} from 'vitest/browser';
import {renderStillOnWeb} from '../render-still-on-web';
import {makeNativeGrid} from './expect-native-pixels';
import {legacyMaskComposites} from './fixtures/mask-image-legacy-composite';
import '../symbol-dispose';
import {
	maskImageSets,
	maskImageSet,
	maskImageSetScene,
} from './fixtures/mask-image-set';
import {maskImageUrl} from './fixtures/mask-image-url';
import {rasterMask} from './fixtures/mask-image-url-sizing';
import {captureNativeReference, compareNativePixels} from './native-reference';
import {testImage} from './utils';

test('renders a same-origin raster URL mask', async () => {
	await page.viewport(500, 180);
	const blob = await (
		await renderStillOnWeb({
			composition: maskImageUrl,
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
		})
	).blob({format: 'png'});

	await testImage({blob, testId: 'mask-image-url', threshold: 0.02});
});

test('renders a same-origin raster URL mask at a higher scale', async () => {
	await page.viewport(1000, 360);
	const blob = await (
		await renderStillOnWeb({
			composition: maskImageUrl,
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			scale: 2,
		})
	).blob({format: 'png'});

	await testImage({blob, testId: 'mask-image-url-scaled', threshold: 0.02});
});

test.for([
	'url("https://example.com/mask.png")',
	'none, url("https://example.com/mask.png")',
	'url("https://example.com/linear-gradient(red,blue).png")',
	'none, url("https://example.com/linear-gradient(red,blue).png")',
])('rejects a cross-origin URL mask: %s', async (maskImage) => {
	const Component: React.FC = () => {
		return (
			<AbsoluteFill
				style={{
					backgroundColor: 'red',
					maskImage,
					maskPosition: '0% 0%',
					maskRepeat: 'no-repeat',
					maskSize: '100% 100%',
				}}
			/>
		);
	};

	await expect(
		renderStillOnWeb({
			composition: {
				component: Component,
				durationInFrames: 1,
				fps: 25,
				height: 100,
				id: 'remote-mask-image-url',
				width: 100,
			},
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
		}),
	).rejects.toThrow(
		'@remotion/web-renderer only supports same-origin, data:, and blob: mask-image URLs.',
	);
});

// KINO-7771: a failed mask layer must release another layer's late bitmap.
test('closes a late raster decode when another mask layer fails', async () => {
	let signalDecoded!: () => void;
	const decoded = new Promise<void>((resolve) => {
		signalDecoded = resolve;
	});
	let releaseDecode!: () => void;
	const held = new Promise<void>((resolve) => {
		releaseDecode = resolve;
	});
	const decode = window.createImageBitmap.bind(window);
	const fetch = window.fetch.bind(window);
	const failure = new URL(
		'/__mask_resource_failure__.png',
		window.location.origin,
	).href;
	let bitmap: ImageBitmap | null = null;
	const decodeSpy = vi
		.spyOn(window, 'createImageBitmap')
		.mockImplementation(async (source: ImageBitmapSource) => {
			const image = await decode(source);
			bitmap = image;
			signalDecoded();
			await held;
			return image;
		});
	const fetchSpy = vi
		.spyOn(window, 'fetch')
		.mockImplementation(async (input, init) => {
			if (String(input) !== failure) return fetch(input, init);
			await decoded;
			return new Response('', {
				status: 500,
				statusText: 'Mask fixture failure',
			});
		});
	const Component = () => (
		<AbsoluteFill
			style={{
				backgroundColor: 'red',
				maskImage: `url("${rasterMask}"), url("${failure}")`,
				maskSize: '16px 8px',
				maskRepeat: 'no-repeat',
			}}
		/>
	);
	try {
		await expect(
			renderStillOnWeb({
				composition: {
					component: Component,
					id: 'mask-resource-failure',
					width: 100,
					height: 100,
					fps: 25,
					durationInFrames: 1,
				},
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			}),
		).rejects.toThrow('HTTP 500');
		releaseDecode();
		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => resolve()),
		);
		expect(bitmap!.width).toBe(0);
	} finally {
		releaseDecode();
		decodeSpy.mockRestore();
		fetchSpy.mockRestore();
		(bitmap as ImageBitmap | null)?.close();
	}
});

test('loads a PNG URL containing gradient syntax through the raster loader', async () => {
	const source = new URL(
		'/mask-linear-gradient(red,blue).png',
		document.baseURI,
	).href;
	const fetch = window.fetch.bind(window);
	let requests = 0;
	const spy = vi.spyOn(window, 'fetch').mockImplementation((input, init) => {
		if (String(input) === source) requests++;
		return fetch(input, init);
	});
	const Component = () => (
		<AbsoluteFill
			style={{
				backgroundColor: 'red',
				maskImage: `url("${source}"), none`,
				maskSize: '16px 8px',
				maskRepeat: 'no-repeat',
			}}
		/>
	);
	try {
		await (
			await renderStillOnWeb({
				composition: {
					component: Component,
					id: 'mask-url-gradient-token',
					width: 40,
					height: 24,
					fps: 25,
					durationInFrames: 1,
				},
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(requests).toBe(1);
	} finally {
		spy.mockRestore();
	}
});

// Computed legacy keywords must survive SVG serialization.
test('preserves legacy mask composites and scaled image-set edges', async (t) => {
	const cases = legacyMaskComposites
		.filter(({composite}) => CSS.supports('-webkit-mask-composite', composite))
		.map(({composition: scene}) => ({composition: scene, frame: 0}));
	const hasLegacyCases = cases.length > 0;
	// Include the interpolated edge at the center of a resized tile. A
	// plain URL control can have the same rounding error as image-set().
	if (CSS.supports('mask-image', `image-set(url("${rasterMask}") 2x)`)) {
		cases.push({
			composition: {...maskImageSet, width: 32, height: 16},
			frame: 1,
		});
	}

	if (!cases.length) {
		t.skip();
		return;
	}

	// Legacy masks need a transparent backdrop to compare alpha. Firefox
	// only runs the opaque tile and cannot capture a transparent screenshot.
	const composition = makeNativeGrid(
		{
			columns: cases.length,
			cases,
		},
		'transparent',
	);
	const native = await captureNativeReference(composition, 0, {
		omitBackground: hasLegacyCases,
	});
	const actual = await renderStillOnWeb({
		composition,
		frame: 0,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const comparison = await compareNativePixels(
		native,
		await actual.blob({format: 'png'}),
	);
	expect(comparison.mismatchedPixels, comparison.evidence ?? undefined).toBe(0);
});

const renderMask = async (composition: typeof maskImageSet, frame: number) => {
	const result = await renderStillOnWeb({
		composition,
		frame,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	return result.blob({format: 'png'});
};

for (const {composition, maskImage, reference} of maskImageSets) {
	test(composition.id, async (t) => {
		if (!CSS.supports('mask-image', maskImage)) return t.skip();
		const actual = renderMask(composition, 0);
		if (!reference) {
			await expect(actual).rejects.toThrow(
				composition.id.includes('cross-origin')
					? /same-origin/
					: /Unsupported mask-image/,
			);
			return;
		}

		const rendered = await actual;
		const expected = await renderMask(
			{
				...composition,
				component: () => (
					<AbsoluteFill
						style={{backgroundColor: 'red', maskImage: reference}}
					/>
				),
			},
			0,
		);
		expect(
			(await compareNativePixels(expected, rendered)).mismatchedPixels,
		).toBe(0);
	});
}

test.for([0, 1])(
	'renders a 2x mask with automatic or explicit sizing at frame %i',
	async (frame, t) => {
		if (!CSS.supports('mask-image', `image-set(url("${rasterMask}") 2x)`))
			return t.skip();
		const expected = await renderMask(maskImageSetScene(true), frame);
		const rendered = await renderMask(maskImageSet, frame);
		expect(
			(await compareNativePixels(expected, rendered)).mismatchedPixels,
		).toBe(0);
	},
);
