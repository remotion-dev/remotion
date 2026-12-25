import {expect, test} from 'vitest';
import {processNode} from '../drawing/process-node';
import {makeInternalState} from '../internal-state';
import '../symbol-dispose';

test('processNode skips children of a canvas with layoutSubtree enabled', async () => {
	const root = document.createElement('div');
	root.style.width = '100px';
	root.style.height = '100px';

	const layoutCanvas = document.createElement('canvas') as HTMLCanvasElement & {
		layoutSubtree?: boolean;
	};
	layoutCanvas.width = 100;
	layoutCanvas.height = 100;
	layoutCanvas.style.width = '100px';
	layoutCanvas.style.height = '100px';
	layoutCanvas.layoutSubtree = true;

	const child = document.createElement('div');
	child.textContent = 'Painted into canvas';
	layoutCanvas.appendChild(child);
	root.appendChild(layoutCanvas);
	document.body.appendChild(root);

	const outputCanvas = new OffscreenCanvas(100, 100);
	const context = outputCanvas.getContext('2d');
	if (!context) {
		throw new Error('Could not create 2D context');
	}

	const internalState = makeInternalState();

	try {
		const result = await processNode({
			textMeasurement: null,
			splitAcrossPaint: false,
			splitOverflow: null,
			element: layoutCanvas,
			context,
			drawContent: null,
			draw: () => {},
			logLevel: 'error',
			parentRect: root.getBoundingClientRect(),
			internalState,
			rootElement: root,
			scale: 1,
			waitForPageResponsiveness: null,
			transformStyleCache: new WeakMap(),
			isolatedElements: new WeakSet(),
		});

		expect(result).toEqual({type: 'skip-children'});
	} finally {
		internalState[Symbol.dispose]();
		root.remove();
	}
});
