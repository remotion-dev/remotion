import {expect, test} from 'vitest';
import {server} from 'vitest/browser';
import {findWords} from '../drawing/text/find-line-breaks.text';
import {getBiggestBoundingClientRect} from '../get-biggest-bounding-client-rect';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectNativePixels} from './expect-native-pixels';
import {
	blurredCaption,
	cjkCaptions,
} from './fixtures/text/justified-cjk-captions';
import {compareNativePixels} from './native-reference';

test.runIf(server.browser === 'chromium')(
	'positions wrapped and justified CJK captions, ruby and emphasis marks',
	async () => {
		await expectNativePixels({
			columns: 4,
			cases: [0, 1, 2, 3, 5, 6, 7, 9].map((frame) => ({
				// Keep the wrapping width and leave room below four 38.4px lines starting at y=8.
				composition: {...cjkCaptions, height: 176},
				frame,
			})),
		});
	},
);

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

test.for([0, 2, 4, 6, 10, 16, 20, 22, 26])(
	'filters positioned glyphs without clipping at frame %i',
	async (frame) => {
		// Odd frames from frame 3 (except frame 5) add padding without moving the ink to check for clipping.
		// A transparent drop-shadow forces a single composite without adding ink.
		const render = async (sampleFrame: number) =>
			(
				await renderStillOnWeb({
					composition: blurredCaption,
					frame: sampleFrame,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});

		const difference = await compareNativePixels(
			await render(frame),
			await render(frame + 1),
		);
		expect(difference.mismatchedPixels, 'frame ' + frame).toBe(0);
	},
);

test('keeps Japanese punctuation with its shaping context', (t) => {
	const span = document.createElement('span');
	span.style.cssText = 'font:bold 32px/1.2 Arial';
	span.textContent = 'う。';
	document.body.appendChild(span);
	t.onTestFinished(() => span.remove());
	expect(findWords(span).tokens.map((token) => token.text)).toEqual(['う。']);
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
		getBiggestBoundingClientRect(
			parent,
			{includePaintOutsets: true, filterRoot: null, scope: 'subtree'},
			true,
		).toJSON();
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
	const bounds = getBiggestBoundingClientRect(
		parent,
		{includePaintOutsets: true, filterRoot: null, scope: 'subtree'},
		true,
	);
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
	const bounds = getBiggestBoundingClientRect(
		parent,
		{includePaintOutsets: true, filterRoot: null, scope: 'subtree'},
		true,
	);
	const rect = child.getBoundingClientRect();
	expect(bounds.right).toBe(rect.left + 4 * rect.width);
	expect(bounds.bottom).toBe(rect.top + 4 * rect.height);
});

test.for(['local', 'parent', 'individual'])(
	'projects caption outline corners through perspective with %s transforms',
	(mode, t) => {
		const parent = document.createElement('div');
		parent.style.cssText =
			'position:absolute;width:20px;height:20px;filter:opacity(.5)';
		parent.textContent = '你';
		const child = document.createElement('div');
		child.style.cssText =
			'position:absolute;left:0;top:0;width:20px;height:20px;transform-origin:0 0;transform:perspective(100px) translateZ(90px);outline:20px solid black';
		if (mode !== 'local') {
			parent.style.perspective = '100px';
			parent.style.perspectiveOrigin = '0 0';
			if (mode === 'individual') {
				child.style.transform = 'none';
				child.style.translate = '0 0 90px';
			} else child.style.transform = 'translateZ(90px)';
		}

		parent.appendChild(child);
		document.body.appendChild(parent);
		t.onTestFinished(() => parent.remove());
		const rect = child.getBoundingClientRect();
		const bounds = getBiggestBoundingClientRect(
			parent,
			{includePaintOutsets: true, filterRoot: null, scope: 'subtree'},
			true,
		);
		expect(Math.round(rect.left - bounds.left)).toBe(200);
		expect(Math.round(bounds.bottom - rect.bottom)).toBe(200);
	},
);

test('uses the unrotated inline box for percentage filter regions', (t) => {
	const parent = document.createElement('div');
	parent.style.cssText =
		'position:absolute;width:300px;height:20px;filter:opacity(.5)';
	parent.innerHTML =
		'<svg width="0" height="0"><filter id="shift-rotate" x="0" y="0" width="200%" height="100%"><feOffset dx="100"/></filter></svg>你';
	const row = document.createElement('div');
	row.style.cssText =
		'position:absolute;left:0;top:0;transform:rotate(90deg);transform-origin:0 0;font:20px/1 monospace';
	const child = document.createElement('span');
	child.textContent = '01234567890123456789';
	child.style.filter = 'url(#shift-rotate)';
	row.appendChild(child);
	parent.appendChild(row);
	document.body.appendChild(parent);
	t.onTestFinished(() => parent.remove());
	const rect = child.getBoundingClientRect();
	const bounds = getBiggestBoundingClientRect(
		parent,
		{includePaintOutsets: true, filterRoot: null, scope: 'subtree'},
		true,
	);
	expect(bounds.bottom).toBeGreaterThanOrEqual(rect.bottom + rect.height);
	expect(child.getBoundingClientRect().toJSON()).toEqual(rect.toJSON());
});

test('keeps the entire blurred box shadow in an overflow-visible caption layer', (t) => {
	const parent = document.createElement('div');
	parent.style.cssText =
		'position:absolute;width:200px;height:200px;filter:opacity(.5)';
	parent.textContent = '你';
	const child = document.createElement('div');
	child.style.cssText = 'position:absolute;inset:0;box-shadow:0 0 100px black';
	parent.appendChild(child);
	document.body.appendChild(parent);
	t.onTestFinished(() => parent.remove());
	const rect = child.getBoundingClientRect();
	const bounds = getBiggestBoundingClientRect(
		parent,
		{includePaintOutsets: true, filterRoot: null, scope: 'subtree'},
		true,
	);
	expect(bounds.left).toBe(rect.left - 200);
	expect(bounds.top).toBe(rect.top - 200);
	expect(bounds.right).toBe(rect.right + 200);
	expect(bounds.bottom).toBe(rect.bottom + 200);
});

test('keeps a directional override with its closing character in one CJK run', (t) => {
	const span = document.createElement('div');
	span.style.cssText = 'text-align:justify;direction:ltr;white-space:nowrap';
	const word = 'カ_\u202EAB_カ_CD\u202C';
	span.textContent = word;
	document.body.appendChild(span);
	t.onTestFinished(() => span.remove());
	expect(findWords(span).tokens.map((token) => token.text)).toEqual([word]);
});

test('reserves bitmap-space text shadow blur under nonuniform caption scaling', (t) => {
	const parent = document.createElement('div');
	parent.style.cssText =
		'position:absolute;width:max-content;filter:opacity(.5)';
	const child = document.createElement('div');
	child.style.cssText =
		'font:16px/1 sans-serif;transform:scale(4,.1);text-shadow:0 0 20px black';
	child.textContent = '你';
	parent.appendChild(child);
	document.body.appendChild(parent);
	t.onTestFinished(() => parent.remove());
	const rect = child.getBoundingClientRect();
	const bounds = getBiggestBoundingClientRect(
		parent,
		{includePaintOutsets: true, filterRoot: null, scope: 'subtree'},
		true,
	);
	expect(rect.top - bounds.top).toBeGreaterThanOrEqual(80);
	expect(bounds.bottom - rect.bottom).toBeGreaterThanOrEqual(80);
});

test('measures wrapped CJK words with directional controls on separate lines', (t) => {
	const span = document.createElement('div');
	span.style.cssText =
		'text-align:justify;direction:ltr;width:42px;font:20px/32px sans-serif;overflow-wrap:anywhere';
	const word = 'カ_\u202EAB_カ_CD\u202C';
	span.textContent = word;
	document.body.appendChild(span);
	t.onTestFinished(() => span.remove());
	expect(span.offsetHeight).toBeGreaterThan(32);
	const {tokens} = findWords(span);
	expect(new Set(tokens.map((token) => token.rect.top)).size).toBeGreaterThan(
		1,
	);
	expect(tokens.map((token) => token.text).join('')).toBe(word);
	expect(span.textContent).toBe(word);
});
