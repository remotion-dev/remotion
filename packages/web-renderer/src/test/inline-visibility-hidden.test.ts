import {expect, test, vi} from 'vitest';
import {processNode} from '../drawing/process-node';
import {makeInternalState} from '../internal-state';
import '../symbol-dispose';

test('processNode skips drawing inline visibility: hidden elements but draws visibility: visible descendants', async () => {
	const scaffoldWrapper = document.createElement('div');
	scaffoldWrapper.style.visibility = 'hidden';

	const root = document.createElement('div');
	root.style.width = '100px';
	root.style.height = '100px';

	const hiddenParent = document.createElement('div');
	hiddenParent.style.width = '100px';
	hiddenParent.style.height = '100px';
	hiddenParent.style.visibility = 'hidden';

	const visibleChild = document.createElement('div');
	visibleChild.style.width = '50px';
	visibleChild.style.height = '50px';
	visibleChild.style.visibility = 'visible';

	hiddenParent.appendChild(visibleChild);
	root.appendChild(hiddenParent);
	scaffoldWrapper.appendChild(root);
	document.body.appendChild(scaffoldWrapper);

	const canvas = new OffscreenCanvas(100, 100);
	const context = canvas.getContext('2d');
	if (!context) {
		throw new Error('Could not create 2D context');
	}

	const internalState = makeInternalState();

	try {
		const drawHidden = vi.fn();
		const hiddenResult = await processNode({
			textMeasurement: null,
			splitAcrossPaint: false,
			splitOverflow: null,
			element: hiddenParent,
			context,
			drawContent: null,
			draw: drawHidden,
			logLevel: 'error',
			parentRect: root.getBoundingClientRect(),
			internalState,
			rootElement: root,
			scale: 1,
			waitForPageResponsiveness: null,
			transformStyleCache: new WeakMap(),
			isolatedElements: new WeakSet(),
		});

		expect(drawHidden).not.toHaveBeenCalled();
		expect(hiddenResult.type).toBe('continue');
		if (hiddenResult.type === 'continue') {
			hiddenResult.cleanupAfterChildren?.();
		}

		const drawVisible = vi.fn();
		await processNode({
			textMeasurement: null,
			splitAcrossPaint: false,
			splitOverflow: null,
			element: visibleChild,
			context,
			drawContent: null,
			draw: drawVisible,
			logLevel: 'error',
			parentRect: root.getBoundingClientRect(),
			internalState,
			rootElement: root,
			scale: 1,
			waitForPageResponsiveness: null,
			transformStyleCache: new WeakMap(),
			isolatedElements: new WeakSet(),
		});

		expect(drawVisible).toHaveBeenCalledTimes(1);
	} finally {
		internalState[Symbol.dispose]();
		scaffoldWrapper.remove();
	}
});
