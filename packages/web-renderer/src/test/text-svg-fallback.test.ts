import {NoReactInternals} from 'remotion/no-react';
import {expect, test, vi} from 'vitest';
import {drawTextWithSvg} from '../drawing/text/draw-text-with-svg';
import {verticalTextFontReady} from './fixtures/vertical-caption';

const paint = async (root: HTMLElement, block: HTMLElement) => {
	document.body.append(root);
	try {
		return await drawTextWithSvg({
			block,
			rootElement: root,
			parentRect: root.getBoundingClientRect(),
			contextToDraw: new OffscreenCanvas(300, 150).getContext('2d')!,
		});
	} finally {
		root.remove();
	}
};

test('keeps underlined text in the live layout around a float', async () => {
	const root = document.createElement('div');
	root.style.width = '240px';
	const float = document.createElement('div');
	Object.assign(float.style, {float: 'left', width: '120px', height: '48px'});
	const block = document.createElement('div');
	block.style.textDecoration = 'underline';
	block.textContent = 'This caption wraps around a floating image.';
	root.append(float, block);
	expect(await paint(root, block)).toBe(false);
});

test('keeps a document-only bold face when the regular face can be embedded', async () => {
	await verticalTextFontReady;
	const family = 'Vertical coverage Bangers';
	const face = await new FontFace(
		family,
		'url(' +
			new URL('../../../example/public/bangers.woff2', import.meta.url).href +
			')',
		{weight: '700'},
	).load();
	document.fonts.add(face);
	try {
		const root = document.createElement('div');
		const block = document.createElement('div');
		block.style.fontFamily = family;
		block.style.textDecoration = 'underline';
		block.style.fontWeight = '700';
		block.textContent = 'Bold caption';
		root.append(block);
		expect(await paint(root, block)).toBe(false);
	} finally {
		document.fonts.delete(face);
	}
});

test('requires coverage for every character in a mixed-script run', async () => {
	await verticalTextFontReady;
	const family = 'Vertical uppercase subset';
	const face = await new FontFace(
		family,
		'url(' +
			new URL('../../../example/public/Roboto-Medium.ttf', import.meta.url)
				.href +
			')',
		{unicodeRange: 'U+0400-04FF'},
	).load();
	document.fonts.add(face);
	try {
		const root = document.createElement('div');
		const block = document.createElement('div');
		block.style.fontFamily = family;
		block.style.textDecoration = 'underline';
		block.textContent = 'HELLOПривет';
		root.append(block);
		expect(await paint(root, block)).toBe(false);
	} finally {
		document.fonts.delete(face);
	}
});

test('keeps live text if only one of two selected fonts can be embedded', async () => {
	await verticalTextFontReady;
	const url =
		new URL('../../../example/public/Roboto-Medium.ttf', import.meta.url).href +
		'?caption-partial';
	const style = document.createElement('style');
	style.textContent =
		'@font-face {font-family: CaptionPartial;src:url("' + url + '")}';
	document.head.append(style);
	try {
		await document.fonts.load('16px CaptionPartial');
		const root = document.createElement('div');
		const block = document.createElement('div');
		block.style.fontFamily = 'Vertical coverage Bangers';
		block.style.textDecoration = 'underline';
		block.textContent = 'First';
		const span = document.createElement('span');
		span.style.fontFamily = 'CaptionPartial';
		span.textContent = 'Second';
		block.append(span);
		root.append(block);
		const fetch = vi
			.spyOn(NoReactInternals, 'fetchFontData')
			.mockRejectedValue(new Error('controlled embedding failure'));
		try {
			const painted = await paint(root, block);
			expect(fetch).toHaveBeenCalledWith(url);
			expect(painted).toBe(false);
		} finally {
			fetch.mockRestore();
		}
	} finally {
		style.remove();
	}
});

test('preserves a paragraph fragmented by an ancestor across columns', async () => {
	const root = document.createElement('div');
	Object.assign(root.style, {
		width: '320px',
		columnCount: '2',
		columnGap: '40px',
		height: '90px',
	});
	const block = document.createElement('p');
	Object.assign(block.style, {
		font: '16px/20px Arial',
		margin: '0',
		textDecoration: 'underline',
	});
	block.textContent =
		'A long caption can flow across columns with a gap between the two sections of this paragraph.';
	root.append(block);
	document.body.append(root);
	try {
		expect(block.getClientRects().length).toBeGreaterThan(1);
		expect(await paint(root, block)).toBe(false);
	} finally {
		root.remove();
	}
});

test('keeps a later document-only face with the same descriptors', async () => {
	await verticalTextFontReady;
	const family = 'Vertical coverage Bangers';
	const root = document.createElement('div');
	const block = document.createElement('div');
	block.style.fontFamily = family;
	block.style.textDecoration = 'underline';
	block.textContent = 'Replacement';
	root.append(block);
	expect(await paint(root, block)).toBe(true);
	const face = await new FontFace(
		family,
		'url(' +
			new URL('../../../example/public/Roboto-Medium.ttf', import.meta.url)
				.href +
			')',
	).load();
	document.fonts.add(face);
	try {
		expect(await paint(root, block)).toBe(false);
	} finally {
		document.fonts.delete(face);
	}

	expect(await paint(root, block)).toBe(true);
});
