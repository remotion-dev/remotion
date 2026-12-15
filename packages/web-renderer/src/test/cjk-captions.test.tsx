import {expect, test} from 'vitest';
import {findWords} from '../drawing/text/find-line-breaks.text';
import {getBiggestBoundingClientRect} from '../get-biggest-bounding-client-rect';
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
	// Odd frames from frame 3 (except frame 5) add padding without moving the ink to check for clipping.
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

test('ignores transforms on non-replaced inline elements when reserving blur space', (t) => {
	const parent = document.createElement('div');
	const span = document.createElement('span');
	parent.style.cssText =
		'position:absolute;width:max-content;font:32px/1 Arial;filter:opacity(.5)';
	span.style.cssText = 'filter:blur(20px);transform:scale(.1)';
	span.textContent = '你';
	parent.appendChild(span);
	document.body.appendChild(parent);
	t.onTestFinished(() => parent.remove());
	const bounds = () =>
		getBiggestBoundingClientRect(parent, 'subtree', true, true).toJSON();
	const scaled = bounds();
	span.style.transform = 'none';
	expect(scaled).toEqual(bounds());
});

test('reserves outline space on each transformed axis', (t) => {
	const parent = document.createElement('div');
	parent.style.cssText =
		'position:absolute;width:20px;height:20px;filter:opacity(.5)';
	parent.textContent = '你';
	const child = document.createElement('div');
	child.style.cssText =
		'position:absolute;left:0;top:0;width:20px;height:20px;transform:scale(3,5);outline:20px solid black';
	parent.appendChild(child);
	document.body.appendChild(parent);
	t.onTestFinished(() => parent.remove());
	const bounds = getBiggestBoundingClientRect(parent, 'subtree', true, true);
	const rect = child.getBoundingClientRect();
	expect(bounds.width).toBe(rect.width + 120);
	expect(bounds.height).toBe(rect.height + 200);
});

test('preserves fractional filter reference boxes under scale', (t) => {
	const parent = document.createElement('div');
	parent.style.cssText =
		'position:absolute;width:20px;height:20px;filter:opacity(.5)';
	parent.innerHTML =
		'<svg width="0" height="0"><filter id="shift-fractional" x="0" y="0" width="400%" height="400%"><feOffset dx="30.5"/></filter></svg>你';
	const child = document.createElement('div');
	child.style.cssText =
		'position:absolute;left:0;top:0;width:10.25px;height:11.25px;transform-origin:top left;transform:scale(16);filter:url(#shift-fractional)';
	parent.appendChild(child);
	document.body.appendChild(parent);
	t.onTestFinished(() => parent.remove());
	const bounds = getBiggestBoundingClientRect(parent, 'subtree', true, true);
	const rect = child.getBoundingClientRect();
	expect(bounds.right).toBe(rect.left + 4 * rect.width);
	expect(bounds.bottom).toBe(rect.top + 4 * rect.height);
});
