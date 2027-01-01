import {expect, test} from 'vitest';
import {turnSvgIntoDrawable} from '../drawing/turn-svg-into-drawable';
import '../symbol-dispose';
import {makeInternalState} from '../internal-state';

test('repairing a corner shorthand keeps the original SVG style selector active', async () => {
	const stylesheet = document.createElement('style');
	stylesheet.setAttribute('data-remotion-styles', '');
	const host = document.createElement('div');
	host.innerHTML = `<svg width="160" height="120" xmlns="http://www.w3.org/2000/svg">
 <style></style>
 <foreignObject width="160" height="120"><div xmlns="http://www.w3.org/1999/xhtml" data-remotion-repaired-style="authored"></div></foreignObject>
 </svg>`;
	document.head.appendChild(stylesheet);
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
			`[style=${JSON.stringify(authored)}][data-remotion-repaired-style="authored"] {background-color: blue !important}`;
		expect(getComputedStyle(box).backgroundColor).toBe('rgb(0, 0, 255)');
		const image = await turnSvgIntoDrawable(svg, null, null);
		const canvas = document.createElement('canvas');
		canvas.width = 160;
		canvas.height = 120;
		const ctx = canvas.getContext('2d')!;
		ctx.drawImage(image, 0, 0);
		expect(ctx.getImageData(2, 2, 1, 1).data[3]).toBe(0);
		if (CSS.supports('corner-shape', 'bevel')) {
			expect(ctx.getImageData(11, 11, 1, 1).data[3]).toBe(0);
		}

		expect(Array.from(ctx.getImageData(80, 60, 1, 1).data)).toEqual([
			0, 0, 255, 255,
		]);
		expect(box.getAttribute('style')).toBe(authored);
	} finally {
		stylesheet.remove();
		host.remove();
	}
});

test('keeps SVG corners after probing an important instance input', async (t) => {
	const host = document.createElement('div');
	host.innerHTML =
		'<svg width="40" height="40"><rect id="corner-instance" width="20" height="20" visibility="var(--show,hidden)"/><use href="#corner-instance" style="--show:visible"/></svg>';
	document.body.append(host);
	t.onTestFinished(() => host.remove());
	const svg = host.querySelector('svg')!;
	const use = host.querySelector('use')!;
	svg.style.borderRadius = '8px';
	svg.style.setProperty('corner-shape', 'bevel');
	svg.style.setProperty('--show', 'hidden', 'important');
	const state = () =>
		['border-top-left-radius', 'corner-top-left-shape', '--show'].map(
			(name) => [
				svg.style.getPropertyValue(name),
				svg.style.getPropertyPriority(name),
			],
		);
	const before = state();
	using stateForRender = makeInternalState();
	const {visibility} = stateForRender;
	visibility.useVariables.set(use, new Map([['--show', 'visible']]));
	for (const node of [svg, ...svg.querySelectorAll('*')])
		visibility.set(node, getComputedStyle(node).visibility);
	await turnSvgIntoDrawable(svg, null, visibility);
	expect(state()).toEqual(before);
});
