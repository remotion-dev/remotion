import {expect, test} from 'vitest';
import {getTextDecorations} from '../drawing/text/text-decoration';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {
	textDecoration,
	decorationBoundaries,
	textDecorationStyles,
	textDecorationWavy,
	underlineInk,
} from './fixtures/text/text-decoration';
import {captureNativeReference, compareNativePixels} from './native-reference';
import {testImage} from './utils';

test('should render text-decoration', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: textDecoration,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({
		blob,
		testId: 'text-decoration',
		threshold: 0,
		allowedMismatchedPixelRatio: 0.01,
	});
});

test('should render text-decoration-styles', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: textDecorationStyles,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({
		blob,
		testId: 'text-decoration-styles',
		threshold: 0,
		allowedMismatchedPixelRatio: 0.01,
	});
});

test('should render text-decoration-wavy', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: textDecorationWavy,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({
		blob,
		testId: 'text-decoration-wavy',
		threshold: 0,
		allowedMismatchedPixelRatio: 0.01,
	});
});

test('leaves underline gaps around descenders and punctuation', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const reference = await captureNativeReference(underlineInk, 0, {
		omitBackground: false,
	});
	const actual = await (
		await renderStillOnWeb({
			composition: underlineInk,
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

test('respects text decoration boundaries', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const native = await captureNativeReference(decorationBoundaries, 0, {
		omitBackground: false,
	});
	const actual = await (
		await renderStillOnWeb({
			composition: decorationBoundaries,
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	expect((await compareNativePixels(native, actual)).mismatchedPixels).toBe(0);
});

test('handles floated flex and grid items in the current browser', (t) => {
	const parent = document.createElement('div');
	const child = document.createElement('span');
	parent.style.textDecoration = 'underline red 4px';
	child.style.cssFloat = 'left';
	parent.appendChild(child);
	document.body.appendChild(parent);
	t.onTestFinished(() => parent.remove());
	for (const display of ['block', 'flex', 'grid']) {
		parent.style.display = display;
		const {before, after} = getTextDecorations({
			span: child,
			computedStyle: getComputedStyle(child),
			onlyBackgroundClipText: false,
		});
		const propagates =
			display !== 'block' && t.task.file.projectName !== 'chromium';
		expect([...before, ...after]).toHaveLength(propagates ? 1 : 0);
	}
});
