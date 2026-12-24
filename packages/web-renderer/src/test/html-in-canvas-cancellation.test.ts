import {expect, test, vi} from 'vitest';
import {waitForBackgrounds} from '../drawing/capture-plan';
import {
	drawWithHtmlInCanvas,
	type HtmlInCanvasContext,
} from '../html-in-canvas';

for (const stage of ['before request', 'waiting for paint', 'after paint']) {
	test(`cancels native capture ${stage} and releases paint resources`, async () => {
		vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
		try {
			const layoutCanvas = Object.assign(new EventTarget(), {
				width: 1,
				height: 1,
				requestPaint: vi.fn(),
			});
			const removePaint = vi.spyOn(layoutCanvas, 'removeEventListener');
			const controller = new AbortController();
			const removeAbort = vi.spyOn(controller.signal, 'removeEventListener');
			const reason = new Error('capture cancelled');
			const reset = vi.fn();
			const drawElementImage = vi.fn();
			if (stage === 'before request') {
				controller.abort(reason);
			}

			const htmlInCanvasContext = {
				layoutCanvas,
				ctx: {reset, drawElementImage},
				wasDrawable: false,
				paintTimedOut: false,
				beginDomComposition: null,
			} as unknown as HtmlInCanvasContext;
			const capture = drawWithHtmlInCanvas({
				scale: null,
				transparent: true,
				htmlInCanvasContext,
				element: document.createElement('div'),
				scaledWidth: 1,
				scaledHeight: 1,
				signal: controller.signal,
				timeoutInMilliseconds: null,
			});
			// Attach the rejection handler before cancelling.
			const rejected = expect(capture).rejects.toBe(reason);
			if (stage === 'after paint') {
				layoutCanvas.dispatchEvent(new Event('paint'));
			}

			controller.abort(reason);
			await rejected;
			expect(removePaint).toHaveBeenCalledWith('paint', expect.any(Function));
			expect(removeAbort).toHaveBeenCalledWith('abort', expect.any(Function));
			expect(vi.getTimerCount()).toBe(0);
			expect(htmlInCanvasContext.paintTimedOut).toBe(false);
			expect(reset).not.toHaveBeenCalled();
			expect(drawElementImage).not.toHaveBeenCalled();
			expect(layoutCanvas.requestPaint).toHaveBeenCalledTimes(
				stage === 'before request' ? 0 : 1,
			);
		} finally {
			vi.useRealTimers();
		}
	});
}

test('removes native paint and abort listeners if requestPaint throws', async () => {
	const reason = new Error('requestPaint failed');
	const layoutCanvas = Object.assign(new EventTarget(), {
		width: 1,
		height: 1,
		requestPaint: () => {
			throw reason;
		},
	});
	const controller = new AbortController();
	const removePaint = vi.spyOn(layoutCanvas, 'removeEventListener');
	const removeAbort = vi.spyOn(controller.signal, 'removeEventListener');
	await expect(
		drawWithHtmlInCanvas({
			scale: null,
			transparent: true,
			htmlInCanvasContext: {
				layoutCanvas,
				ctx: {},
				wasDrawable: false,
				paintTimedOut: false,
				beginDomComposition: null,
			} as unknown as HtmlInCanvasContext,
			element: document.createElement('div'),
			scaledWidth: 1,
			scaledHeight: 1,
			signal: controller.signal,
			timeoutInMilliseconds: null,
		}),
	).rejects.toBe(reason);
	expect(removePaint).toHaveBeenCalledWith('paint', expect.any(Function));
	expect(removeAbort).toHaveBeenCalledWith('abort', expect.any(Function));
});

test('honors custom timeoutInMilliseconds when waiting for native paint', async () => {
	vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
	try {
		const layoutCanvas = Object.assign(new EventTarget(), {
			width: 1,
			height: 1,
			requestPaint: vi.fn(),
		});
		const htmlInCanvasContext = {
			layoutCanvas,
			ctx: {},
			wasDrawable: false,
			paintTimedOut: false,
			beginDomComposition: null,
		} as unknown as HtmlInCanvasContext;

		const capture = drawWithHtmlInCanvas({
			scale: null,
			transparent: true,
			htmlInCanvasContext,
			element: document.createElement('div'),
			scaledWidth: 1,
			scaledHeight: 1,
			signal: null,
			timeoutInMilliseconds: 12_000,
		});
		const rejected = expect(capture).rejects.toThrow(
			'Native canvas paint timed out after 12000ms',
		);

		vi.advanceTimersByTime(5_000);
		expect(htmlInCanvasContext.paintTimedOut).toBe(false);

		vi.advanceTimersByTime(7_000);
		await rejected;
		expect(htmlInCanvasContext.paintTimedOut).toBe(true);
	} finally {
		vi.useRealTimers();
	}
});

for (const cancel of [true, false]) {
	test(`releases pending CSS backgrounds on ${cancel ? 'abort' : 'timeout'}`, async () => {
		vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
		const clear = vi.spyOn(HTMLImageElement.prototype, 'removeAttribute');
		const controller = new AbortController();
		const removed = vi.spyOn(controller.signal, 'removeEventListener');
		try {
			const pending = waitForBackgrounds(
				new Set(['/1.jpg?slow-background']),
				controller.signal,
				100,
			);
			if (cancel) controller.abort(new Error('aborted'));
			else vi.advanceTimersByTime(100);
			await expect(pending).rejects.toThrow(cancel ? /abort/i : /Timed out/);
			expect(clear).toHaveBeenCalledWith('src');
			const image = clear.mock.contexts[0] as HTMLImageElement;
			expect(image.onload).toBeNull();
			expect(image.onerror).toBeNull();
			expect(removed).toHaveBeenCalledWith('abort', expect.any(Function));
			expect(vi.getTimerCount()).toBe(0);
		} finally {
			clear.mockRestore();
			vi.useRealTimers();
		}
	});
}
