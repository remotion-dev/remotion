import {expect, onTestFinished, test} from 'vitest';
import {page} from 'vitest/browser';
import {renderStillOnWeb} from '../render-still-on-web';
import {fontStretch} from './fixtures/text/font-stretch';
import '../symbol-dispose';
import {fontStyle} from './fixtures/text/font-style';
import {fontVariantCaps} from './fixtures/text/font-variant-caps';
import {letterSpacing} from './fixtures/text/letter-spacing';
import {paragraphs} from './fixtures/text/paragraphs';
import {textFixture} from './fixtures/text/text';
import {captionCases, textTransform} from './fixtures/text/text-transform';
import {captureNativeReference, compareNativePixels} from './native-reference';
import {testImage} from './utils';

test('should render text', async (t) => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: textFixture,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({
		blob,
		testId: 'text-fixture',
		threshold: 0,
		allowedMismatchedPixelRatio:
			t.task.file.projectName === 'webkit'
				? 0.09
				: t.task.file.projectName === 'chromium'
					? 0.05
					: 0.001,
	});
});

test('should render paragraphs', async (t) => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: paragraphs,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	// The Chinese and Japanese fallback glyphs differ between macOS 26 and 27.
	// Select by the host, never by which screenshot matches.
	const macOS27 =
		process.env.REMOTION_TEST_DARWIN_MAJOR === '27' &&
		t.task.file.projectName !== 'firefox';
	await testImage({
		blob,
		testId: macOS27 ? 'paragraphs-macos27' : 'paragraphs',
		threshold: 0.03,
	});
});

test('should render text with letter spacing', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: letterSpacing,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({
		blob,
		testId: 'letter-spacing',
		threshold: 0,
		allowedMismatchedPixelRatio: 0.01,
	});
});

test('should render text with text transform', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: textTransform,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({
		blob,
		testId: 'text-transform',
		threshold: 0,
		allowedMismatchedPixelRatio: 0.01,
	});
});

test('should render text with font style', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: fontStyle,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({
		blob,
		testId: 'font-style',
		threshold: 0,
		allowedMismatchedPixelRatio: 0.01,
	});
});

test('should render text with font stretch', async (t) => {
	if (t.task.file.projectName === 'chromium') {
		const descriptor = Object.getOwnPropertyDescriptor(
			OffscreenCanvasRenderingContext2D.prototype,
			'fontStretch',
		);

		if (!descriptor?.set) {
			throw new Error('Expected offscreen canvas fontStretch setter');
		}

		Object.defineProperty(
			OffscreenCanvasRenderingContext2D.prototype,
			'fontStretch',
			{
				...descriptor,
				get: descriptor.get,
				set(value: CanvasFontStretch) {
					if ((value as string).endsWith('%')) {
						throw new TypeError(
							`The provided value '${value}' is not a valid enum value of type CanvasFontStretch.`,
						);
					}

					descriptor.set?.call(this, value);
				},
			},
		);

		onTestFinished(() => {
			Object.defineProperty(
				OffscreenCanvasRenderingContext2D.prototype,
				'fontStretch',
				descriptor,
			);
		});
	}

	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: fontStretch,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({
		blob,
		testId: 'font-stretch',
		threshold: 0,
		allowedMismatchedPixelRatio: 0.01,
	});
});

test('should render text with font variant caps', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: fontVariantCaps,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({
		blob,
		testId: 'font-variant-caps',
		threshold: 0,
		allowedMismatchedPixelRatio: 0.01,
	});
});

test('uses browser casing for captions with inherited languages', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	await page.viewport(captionCases.width, captionCases.height);
	const reference = await captureNativeReference(captionCases, 0, {
		omitBackground: false,
	});
	const actual = await (
		await renderStillOnWeb({
			composition: captionCases,
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
});

test.for([
	{name: 'centered', fontSize: 700, style: {}},
	{name: 'translated', fontSize: 700, style: {transform: 'translateY(0.25px)'}},
	{
		name: 'relatively positioned',
		fontSize: 300,
		style: {position: 'relative' as const, top: 0.25},
	},
])('snaps large $name text in Chromium', async ({fontSize, style}, t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const largeCaption = {
		id: 'largeCaption',
		width: 400,
		height: 600,
		fps: 30,
		durationInFrames: 1,
		component: () => (
			<div
				style={{
					position: 'absolute',
					inset: 0,
					display: 'flex',
					flexDirection: 'column',
					alignItems: 'center',
					justifyContent: 'center',
					backgroundColor: 'rgb(10, 17, 27)',
					color: 'blue',
					fontSize,
					fontFamily: 'Arial',
				}}
			>
				<div style={style}>0</div>
			</div>
		),
	} as const;
	await page.viewport(largeCaption.width, largeCaption.height);
	const reference = await captureNativeReference(largeCaption, 0, {
		omitBackground: false,
	});
	const actual = await (
		await renderStillOnWeb({
			composition: largeCaption,
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
});
