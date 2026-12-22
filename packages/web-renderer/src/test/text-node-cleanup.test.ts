import {expect, test} from 'vitest';
import {findWords} from '../drawing/text/find-line-breaks.text';
import {handleTextNode} from '../drawing/text/handle-text-node';
import {makeInternalState} from '../internal-state';

const checkTextCleanup = async (split = false) => {
	const container = document.createElement('div');
	container.id = 'text-node-cleanup';
	container.style.width = '200px';
	container.style.height = '50px';
	const textNode = document.createTextNode('Hello world');
	container.appendChild(textNode);
	const suffix = document.createTextNode('!');
	if (split) {
		container.style.display = 'flex';
		container.appendChild(suffix);
	}

	document.body.appendChild(container);

	const canvas = new OffscreenCanvas(200, 50);
	const context = canvas.getContext('2d');
	if (!context) {
		throw new Error('Could not create 2D context');
	}

	context.measureText = () => {
		throw new Error('Measure failed');
	};

	const internalState = makeInternalState();

	try {
		await expect(
			handleTextNode({
				node: textNode,
				context,
				logLevel: 'error',
				parentRect: container.getBoundingClientRect(),
				internalState,
				rootElement: container,
				onlyBackgroundClipText: false,
				scale: 1,
				waitForPageResponsiveness: null,
				transformStyleCache: new WeakMap(),
				isolatedElements: new WeakSet(),
			}),
		).rejects.toThrow('Measure failed');

		expect(container.childNodes.length).toBe(split ? 2 : 1);
		expect(container.firstChild).toBe(textNode);
		if (split) expect(container.lastChild).toBe(suffix);
		expect(container.textContent).toBe(split ? 'Hello world!' : 'Hello world');
	} finally {
		internalState[Symbol.dispose]();
		container.remove();
	}
};

test('handleTextNode restores the original text node if drawing throws', () =>
	checkTextCleanup());

test('restore both text nodes of a flex item when measurement throws', () =>
	checkTextCleanup(true));

test('a box shadow on the measurement span still invokes the text renderer', async (t) => {
	const style = document.createElement('style');
	style.textContent =
		'#text-node-cleanup > span {display:block;width:200px;height:50px;box-shadow:0 0 8px black}';
	document.head.appendChild(style);
	t.onTestFinished(() => style.remove());
	await checkTextCleanup();
});

test('findWords restores span textContent if measurement throws', () => {
	const span = document.createElement('span');
	span.textContent = 'Hello world';
	document.body.appendChild(span);

	const originalGetClientRects = Element.prototype.getClientRects;
	Element.prototype.getClientRects = () => {
		throw new Error('Layout failed');
	};

	try {
		expect(() => findWords(span)).toThrow('Layout failed');
		expect(span.childNodes.length).toBe(1);
		expect(span.textContent).toBe('Hello world');
	} finally {
		Element.prototype.getClientRects = originalGetClientRects;
		span.remove();
	}
});
