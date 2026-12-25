import {AbsoluteFill} from 'remotion';
import {expect, test} from 'vitest';
import {isWebKit} from '../drawing/opacity';
import {
	makeRasterImageLoaderState,
	getUrlImageResource,
} from '../drawing/raster-image-loader';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {createPixelatedBackgroundSamplerLifetime} from './fixtures/background-image-pixelated-sampler-lifetime';
import {createSpaceTextMask} from './fixtures/background-image-space-text-mask';
import {
	backgroundImageSvg,
	backgroundVector,
} from './fixtures/background-image-svg';
import {backgroundImageUrl} from './fixtures/background-image-url';
import {backgroundImageContain} from './fixtures/background-image-url-contain';
import {
	backgroundImagePixelated,
	backgroundImagePixelatedContexts,
} from './fixtures/background-image-url-pixelated';
import {backgroundImageRound} from './fixtures/background-image-url-round';
import {backgroundImageSpace} from './fixtures/background-image-url-space';
import {captureNativeReference, compareNativePixels} from './native-reference';
import {testCompositions, testImage} from './utils';

test.skipIf(!navigator.userAgent.includes('Chrome'))(
	'renders spaced, rounded and pixelated backgrounds',
	async () => {
		await testCompositions({
			scale: null,
			cases: [
				backgroundImageSpace,
				backgroundImageRound,
				backgroundImagePixelated,
				backgroundImagePixelatedContexts,
			].map((composition) => ({composition, frame: 1})),
			columns: 2,
			testId: 'background-image-repeat-and-sampling',
		});
	},
);

test('renders raster URL background sizes and repeats', async () => {
	const blob = await (
		await renderStillOnWeb({
			composition: backgroundImageUrl,
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	await testImage({
		blob,
		testId: 'background-image-url',
	});
});

// PR #13036: source-in must mask combined backgrounds once, not multiply glyph alpha.
test('opaque text background ignores the color alpha underneath', async () => {
	const fixture = (backgroundColor: string) => ({
		id: 'background-text-mask-alpha',
		width: 400,
		height: 120,
		fps: 25,
		durationInFrames: 1,
		component: () => (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						width: 400,
						height: 120,
						fontFamily: 'Arial',
						fontSize: 96,
						fontWeight: 900,
						lineHeight: '120px',
						backgroundColor,
						backgroundImage: 'linear-gradient(to right, #123456, #654321)',
						backgroundClip: 'text',
						WebkitBackgroundClip: 'text',
						color: 'transparent',
					}}
				>
					MASK
				</div>
			</AbsoluteFill>
		),
	});
	const render = async (backgroundColor: string) =>
		(
			await renderStillOnWeb({
				composition: fixture(backgroundColor),
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	const semi = await render('rgba(255,0,0,0.5)');
	const opaque = await render('rgb(255,0,0)');
	const result = await compareNativePixels(opaque, semi);

	expect(result.mismatchedPixels).toBe(0);
});

// PR #13036: preserve the native contain repeat period.
test('renders native contain tile repeat periods', async () => {
	const blob = await (
		await renderStillOnWeb({
			composition: backgroundImageContain,
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	await testImage({
		blob,
		testId: 'background-image-contain',
	});
});

// PR #13101: all spaced tiles must accumulate before source-in masks them once.
test('text-clipped space tiles preserve earlier tiles on transparent backgrounds', async () => {
	const render = async (backgroundColor: string) =>
		(
			await renderStillOnWeb({
				composition: createSpaceTextMask(backgroundColor),
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	const transparent = await render('transparent');
	const white = await render('white');
	const result = await compareNativePixels(white, transparent);
	expect(result.mismatchedPixels).toBe(0);
});

// Pixelated patterns must not change the sampler used by later auto backgrounds.
test('pixelated backgrounds restore smoothing before later siblings', async () => {
	const render = async (paintPixelated: boolean) =>
		(
			await renderStillOnWeb({
				composition: createPixelatedBackgroundSamplerLifetime(paintPixelated),
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	const control = await render(false);
	const afterPixelated = await render(true);
	const result = await compareNativePixels(control, afterPixelated);
	expect(result.mismatchedPixels, result.evidence ?? undefined).toBe(0);
});

// An SVG without intrinsic dimensions must resolve its size separately
// for each use. The reference uses only opaque, integer-aligned rectangles.
test('sizes one SVG as a repeated background and a contained logo', async () => {
	const {width, height} = backgroundImageSvg;
	const expected = new OffscreenCanvas(width, height).getContext('2d')!;
	expected.fillStyle = '#15243d';
	expected.fillRect(0, 0, width, height);
	const logo = (x: number, y: number, unit: number) => {
		expected.fillStyle = '#45cbaa';
		expected.fillRect(x + 2 * unit, y + 2 * unit, 12 * unit, 4 * unit);
		expected.fillRect(x + 2 * unit, y + 6 * unit, 4 * unit, 8 * unit);
		expected.fillStyle = '#ffbd45';
		expected.fillRect(x + 8 * unit, y + 8 * unit, 6 * unit, 6 * unit);
	};

	for (let x = 0; x < 160; x += 40)
		for (let y = 0; y < 160; y += 40) logo(x, y, 2.5);
	logo(160, 0, 10);
	const reference = await expected.canvas.convertToBlob();
	const blob = URL.createObjectURL(
		new Blob([backgroundVector], {type: 'image/svg+xml'}),
	);
	try {
		for (const src of [backgroundImageSvg.defaultProps.src, blob]) {
			const output = await renderStillOnWeb({
				composition: backgroundImageSvg,
				frame: 0,
				inputProps: {src},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			});
			const actual = await output.blob({format: 'png'});
			expect(
				(await compareNativePixels(reference, actual)).mismatchedPixels,
			).toBe(0);
		}
	} finally {
		URL.revokeObjectURL(blob);
	}
});

test('shares SVG images with masks but rejects external mask fragments on cache hits', async () => {
	using state = makeRasterImageLoaderState({
		signal: null,
		timeoutInMilliseconds: 5000,
	});
	const src = new URL('/nonzero-viewbox.svg', location.href).href;
	const resource = await getUrlImageResource({
		src,
		state,
		sourceProperty: 'background-image',
	});
	expect(resource.image).toBeNull();
	expect(
		await getUrlImageResource({src, state, sourceProperty: 'mask-image'}),
	).toBe(resource);
	const fragment = src + '#mask';
	await getUrlImageResource({
		src: fragment,
		state,
		sourceProperty: 'background-image',
	});
	await expect(
		getUrlImageResource({src: fragment, state, sourceProperty: 'mask-image'}),
	).rejects.toThrow(/External SVG mask fragments/);
	await expect(
		getUrlImageResource({
			src: 'data:image/svg+xml,bad',
			state,
			sourceProperty: 'background-image',
		}),
	).rejects.toThrow(/Could not load background-image/);
	state.finishFrame();
	state.finishFrame();
	expect(state.cache.size).toBe(0);
});

test('renders the same SVG in light and dark color schemes in one frame', async () => {
	const svg =
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><style>rect{fill:black}@media(prefers-color-scheme:dark){rect{fill:white}}</style><rect width="16" height="16"/></svg>';
	const backgroundImage =
		'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
	const composition = {
		...backgroundImageSvg,
		width: 32,
		height: 16,
		component: () => (
			<AbsoluteFill style={{flexDirection: 'row'}}>
				{['light', 'dark'].map((colorScheme) => (
					<div
						key={colorScheme}
						style={{width: 16, height: 16, colorScheme, backgroundImage}}
					/>
				))}
			</AbsoluteFill>
		),
	};
	const output = await renderStillOnWeb({
		composition,
		frame: 0,
		inputProps: backgroundImageSvg.defaultProps,
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const expected = new OffscreenCanvas(32, 16).getContext('2d')!;
	expected.fillRect(0, 0, 16, 16);
	expected.fillStyle = 'white';
	expected.fillRect(16, 0, 16, 16);
	const result = await compareNativePixels(
		// WebKit can paint both variants in the system scheme. Compare against
		// its native CSS rendering instead of assuming it supports the override.
		isWebKit(navigator.userAgent)
			? await captureNativeReference(composition, 0, {omitBackground: false})
			: await expected.canvas.convertToBlob(),
		await output.blob({format: 'png'}),
	);
	expect(result.mismatchedPixels, result.evidence ?? undefined).toBe(0);
});
