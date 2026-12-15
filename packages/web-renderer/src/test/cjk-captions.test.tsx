import {expect, test} from 'vitest';
import {findWords} from '../drawing/text/find-line-breaks.text';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {
	blurredCaption,
	cjkCaptions,
} from './fixtures/text/justified-cjk-captions';
import {captureNativeReference, compareNativePixels} from './native-reference';
test('positions wrapped and justified CJK captions', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	for (let frame = 0; frame < cjkCaptions.durationInFrames; frame++) {
		const reference = await captureNativeReference(cjkCaptions, frame, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition: cjkCaptions,
				frame,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	}
});

test('keeps non-CJK shaping and decoration ranges independent of character positions', (t) => {
	const span = document.createElement('span');
	span.style.cssText =
		'text-align:justify; white-space:nowrap; text-decoration:underline dashed;';
	span.textContent = 'カタカナ_سلام 你好';
	document.body.appendChild(span);
	t.onTestFinished(() => span.remove());
	const {tokens, decorationTokens} = findWords(span);
	expect(tokens.some((token) => token.text.includes('سلام'))).toBe(true);
	expect(tokens.some((token) => token.text === '你')).toBe(true);
	expect(
		decorationTokens.filter((token) => token.text === '你好'),
	).toHaveLength(1);
});

test('filters positioned glyphs as a group without clipping outlines, nested blur or underlines', async () => {
	// Frames 3, 7, 9, 11, 13, 15, 17, 19 and 21 add padding without moving the ink to check for clipping.
	// A transparent drop-shadow forces a single composite without adding ink.
	const render = async (frame: number) =>
		(
			await renderStillOnWeb({
				composition: blurredCaption,
				frame,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	for (let frame = 0; frame < blurredCaption.durationInFrames; frame += 2) {
		const difference = await compareNativePixels(
			await render(frame),
			await render(frame + 1),
		);
		expect(difference.mismatchedPixels, 'frame ' + frame).toBe(0);
	}
});
