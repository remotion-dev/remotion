import {expect, test} from 'vitest';
import '../symbol-dispose';
import {turnSvgIntoDrawable} from '../drawing/turn-svg-into-drawable';

test('repairing a corner shorthand keeps the original SVG style selector active', async () => {
	const host = document.createElement('div');
	host.innerHTML = `<svg width="160" height="120" xmlns="http://www.w3.org/2000/svg">
 <style></style>
 <foreignObject width="160" height="120"><div xmlns="http://www.w3.org/1999/xhtml"></div></foreignObject>
 </svg>`;
	document.body.appendChild(host);
	try {
		const svg = host.querySelector('svg')!;
		const box = host.querySelector('div')!;
		Object.assign(box.style, {
			width: '160px',
			height: '120px',
			backgroundColor: 'red',
			borderRadius: '30px',
		});
		box.style.setProperty('corner-shape', 'bevel');
		const authored = box.getAttribute('style');
		svg.querySelector('style')!.textContent =
			`[style=${JSON.stringify(authored)}] {background-color: blue !important}`;
		expect(getComputedStyle(box).backgroundColor).toBe('rgb(0, 0, 255)');
		const image = await turnSvgIntoDrawable(svg, null, null);
		const canvas = document.createElement('canvas');
		canvas.width = 160;
		canvas.height = 120;
		const ctx = canvas.getContext('2d')!;
		ctx.drawImage(image, 0, 0);
		expect(Array.from(ctx.getImageData(80, 60, 1, 1).data)).toEqual([
			0, 0, 255, 255,
		]);
		expect(box.getAttribute('style')).toBe(authored);
	} finally {
		host.remove();
	}
});
