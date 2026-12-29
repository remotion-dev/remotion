import {AbsoluteFill} from 'remotion';
import {expect, test, vi} from 'vitest';
import {page} from 'vitest/browser';
import {renderStillOnWeb} from '../render-still-on-web';
import {makeNativeGrid} from './expect-native-pixels';
import {maskImageSvg} from './fixtures/background-image-svg';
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
test('preserves supported legacy mask composite operators', async (t) => {
	const cases = legacyMaskComposites.filter(({composite}) =>
		CSS.supports('-webkit-mask-composite', composite),
	);
	if (!cases.length) {
		t.skip();
		return;
	}

	// Keep the transparent backdrop so the comparison includes the alpha channel.
	const composition = makeNativeGrid(
		{
			columns: cases.length,
			cases: cases.map((entry) => ({composition: entry.composition, frame: 0})),
		},
		'transparent',
	);
	const native = await captureNativeReference(composition);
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

test('uses SVG image alpha or luminance at the CSS mask size', async () => {
	const {width, height} = maskImageSvg;
	const reference = new OffscreenCanvas(width, height).getContext('2d')!;
	reference.fillStyle = '#15243d';
	reference.fillRect(0, 0, width, height);
	reference.fillStyle = '#45cbaa';
	for (const x of [0, 160]) {
		reference.fillRect(x + 20, 20, 120, 40);
		reference.fillRect(x + 20, 60, 40, 80);
	}

	// Black is opaque on the left but contributes no luminance on the right.
	reference.fillRect(80, 80, 60, 60);
	const result = await renderStillOnWeb({
		composition: maskImageSvg,
		frame: 0,
		inputProps: maskImageSvg.defaultProps,
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const png = await result.blob({format: 'png'});
	expect(
		(await compareNativePixels(await reference.canvas.convertToBlob(), png))
			.mismatchedPixels,
	).toBe(0);
});

test('zero-width and zero-height SVG tiles hide the masked panel with round repetition', async () => {
	const {src} = maskImageSvg.defaultProps;
	const output = await renderStillOnWeb({
		composition: {
			...maskImageSvg,
			component: () => (
				<AbsoluteFill
					style={{backgroundColor: '#15243d', flexDirection: 'row'}}
				>
					{['0px 8px', '8px 0%'].map((maskSize) => (
						<div
							key={maskSize}
							style={{
								width: 160,
								backgroundColor: '#45cbaa',
								maskImage: 'url("' + src + '")',
								maskSize,
								maskRepeat: 'round',
							}}
						/>
					))}
				</AbsoluteFill>
			),
		},
		frame: 0,
		inputProps: maskImageSvg.defaultProps,
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const reference = new OffscreenCanvas(
		maskImageSvg.width,
		maskImageSvg.height,
	).getContext('2d')!;
	reference.fillStyle = '#15243d';
	reference.fillRect(0, 0, maskImageSvg.width, maskImageSvg.height);
	const result = await compareNativePixels(
		await reference.canvas.convertToBlob(),
		await output.blob({format: 'png'}),
	);
	expect(result.mismatchedPixels, result.evidence ?? undefined).toBe(0);
});
