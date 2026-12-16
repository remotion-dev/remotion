import {expect, test} from 'vitest';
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
