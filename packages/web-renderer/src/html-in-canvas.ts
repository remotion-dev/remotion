import {prepareFittedCanvases} from './drawing/prepare-fitted-canvases';
type Canvas2DWithDrawElement = CanvasRenderingContext2D & {
	drawElementImage: (
		element: Element,
		dx: number,
		dy: number,
		dwidth: number,
		dheight: number,
	) => void;
};

type HTMLCanvasWithLayoutSubtree = HTMLCanvasElement & {
	layoutSubtree?: boolean;
	requestPaint?: () => void;
};

export const supportsNativeHtmlInCanvas = (): boolean => {
	if (typeof document === 'undefined') {
		return false;
	}

	const ctx = document
		.createElement('canvas')
		.getContext('2d') as Canvas2DWithDrawElement | null;
	return typeof ctx?.drawElementImage === 'function';
};

export const containsLayoutSubtreeCanvas = (element: HTMLElement): boolean => {
	return Array.from(element.querySelectorAll('canvas')).some(
		(canvas) =>
			(canvas as HTMLCanvasWithLayoutSubtree).layoutSubtree === true ||
			canvas.getAttribute('content') === 'drawable',
	);
};

const NATIVE_PAINT_TIMEOUT_MS = 5_000;

export type HtmlInCanvasContext = {
	layoutCanvas: HTMLCanvasWithLayoutSubtree;
	ctx: Canvas2DWithDrawElement;
	wasDrawable: boolean;
	paintTimedOut: boolean;
};

// Keep the existing React tree, media playback and iframe state intact.
export const setDrawableParent = (
	context: HtmlInCanvasContext,
	element: HTMLElement,
	drawable: boolean,
) => {
	const {layoutCanvas, wasDrawable} = context;
	const wrapper = layoutCanvas.parentElement;
	const isDrawable = element.parentElement === layoutCanvas;
	if (!wrapper || isDrawable === drawable) {
		return;
	}

	if (drawable) {
		element.setAttribute('drawable', '');
		layoutCanvas.moveBefore(element, null);
	} else {
		wrapper.moveBefore(element, layoutCanvas);
		if (!wasDrawable) {
			element.removeAttribute('drawable');
		}
	}
};

/**
 * Keep a persistent canvas beside the scaffold until a frame qualifies for native capture.
 * Must be called once before rendering begins; the canvas stays in the DOM for the
 * lifetime of the render.
 */
export const setupHtmlInCanvas = ({
	wrapper,
	div,
	width,
	height,
	pixelDensity,
}: {
	wrapper: HTMLDivElement;
	div: HTMLDivElement;
	width: number;
	height: number;
	pixelDensity: number;
}): HtmlInCanvasContext | null => {
	if (!supportsNativeHtmlInCanvas()) {
		return null;
	}

	const layoutCanvas = document.createElement(
		'canvas',
	) as HTMLCanvasWithLayoutSubtree;
	layoutCanvas.setAttribute('content', 'drawable');
	layoutCanvas.layoutSubtree = true;

	layoutCanvas.width = Math.ceil(width * pixelDensity);
	layoutCanvas.height = Math.ceil(height * pixelDensity);
	layoutCanvas.style.position = 'absolute';
	layoutCanvas.style.top = '0';
	layoutCanvas.style.left = '0';
	layoutCanvas.style.width = `${width}px`;
	layoutCanvas.style.height = `${height}px`;
	// The wrapper has visibility:hidden which is inherited. Override it so
	// Chromium's paint pipeline creates a paint record for the layoutsubtree
	// children. The spec says children "behave as if visible" but in practice
	// inherited visibility:hidden can suppress the internal snapshot.
	layoutCanvas.style.visibility = 'visible';

	const maybeCtx = layoutCanvas.getContext(
		'2d',
	) as Canvas2DWithDrawElement | null;
	if (
		!maybeCtx ||
		typeof maybeCtx.drawElementImage !== 'function' ||
		typeof layoutCanvas.requestPaint !== 'function'
	) {
		layoutCanvas.width = 0;
		layoutCanvas.height = 0;
		return null;
	}

	const wasDrawable = div.hasAttribute('drawable');
	wrapper.appendChild(layoutCanvas);
	const context = {
		layoutCanvas,
		ctx: maybeCtx,
		wasDrawable,
		paintTimedOut: false,
	};
	if (div.querySelector('canvas')) {
		setDrawableParent(context, div, true);
	}

	return context;
};

const waitForPaint = (
	htmlInCanvasContext: HtmlInCanvasContext,
	signal: AbortSignal | null,
	timeoutInMilliseconds: number,
): Promise<void> => {
	const {layoutCanvas} = htmlInCanvasContext;
	return new Promise((resolve, reject) => {
		let paintTimer: ReturnType<typeof setTimeout> | null = null;
		let onPaint: () => void = () => undefined;
		let onAbort: () => void = () => undefined;

		const cleanup = () => {
			layoutCanvas.removeEventListener('paint', onPaint);
			signal?.removeEventListener('abort', onAbort);
			if (paintTimer !== null) {
				clearTimeout(paintTimer);
			}
		};

		onAbort = () => {
			cleanup();
			reject(signal!.reason);
		};

		onPaint = () => {
			// Chromium dispatches paint during compositor commit. Resume in a new task
			// so WebGL context eviction cannot destroy a texture layer during commit.
			// Remove this workaround once the Chromium fix ships in supported Chrome versions.
			// https://github.com/remotion-dev/remotion/issues/12293
			if (paintTimer !== null) {
				clearTimeout(paintTimer);
			}

			paintTimer = setTimeout(() => {
				cleanup();
				resolve();
			}, 0);
		};

		if (signal?.aborted) {
			onAbort();
			return;
		}

		layoutCanvas.addEventListener('paint', onPaint, {once: true});
		signal?.addEventListener('abort', onAbort, {once: true});
		paintTimer = setTimeout(() => {
			cleanup();
			htmlInCanvasContext.paintTimedOut = true;
			reject(
				new Error(
					`Native canvas paint timed out after ${timeoutInMilliseconds}ms`,
				),
			);
		}, timeoutInMilliseconds);
		try {
			layoutCanvas.requestPaint!();
		} catch (error) {
			cleanup();
			reject(error);
		}
	});
};

/**
 * Triggers a fresh paint record via requestPaint(), waits for the paint event,
 * then captures the element into an OffscreenCanvas using drawElementImage.
 *
 * The caller is responsible for ensuring the frame content is ready (via
 * waitForReady) before calling this function.
 */
export const drawWithHtmlInCanvas = async ({
	scale,
	htmlInCanvasContext,
	element,
	scaledWidth,
	scaledHeight,
	signal,
	transparent,
	timeoutInMilliseconds,
}: {
	htmlInCanvasContext: HtmlInCanvasContext;
	element: HTMLElement;
	scale: number | null;
	scaledWidth: number;
	scaledHeight: number;
	signal: AbortSignal | null;
	transparent: boolean;
	timeoutInMilliseconds: number | null;
}): Promise<OffscreenCanvasRenderingContext2D> => {
	const {ctx, layoutCanvas} = htmlInCanvasContext;
	// Chromium can paint a 3D frame before we decide to use the DOM composer.
	// Only attach ordinary DOM content for the duration of a native capture.
	const temporary = element.parentElement !== layoutCanvas;
	using _restore = {
		[Symbol.dispose]() {
			if (temporary) {
				setDrawableParent(htmlInCanvasContext, element, false);
			}
		},
	};
	setDrawableParent(htmlInCanvasContext, element, true);

	if (
		layoutCanvas.width !== scaledWidth ||
		layoutCanvas.height !== scaledHeight
	) {
		layoutCanvas.width = scaledWidth;
		layoutCanvas.height = scaledHeight;
	}

	using _canvases =
		!signal?.aborted &&
		/Chrom(?:e|ium)\/15[89]\./.test(
			element.ownerDocument.defaultView?.navigator.userAgent ?? '',
		)
			? prepareFittedCanvases(element, scale ?? 1)
			: null;
	await waitForPaint(
		htmlInCanvasContext,
		signal,
		timeoutInMilliseconds ?? NATIVE_PAINT_TIMEOUT_MS,
	);

	ctx.reset();
	ctx.drawElementImage(element, 0, 0, scaledWidth, scaledHeight);

	const offscreen = new OffscreenCanvas(scaledWidth, scaledHeight);
	const offCtx = offscreen.getContext('2d', {alpha: transparent});
	if (!offCtx) {
		throw new Error('Could not get offscreen context');
	}

	if (!transparent) {
		offCtx.fillRect(0, 0, scaledWidth, scaledHeight);
	}

	offCtx.drawImage(layoutCanvas, 0, 0);
	return offCtx;
};

export const teardownHtmlInCanvas = ({
	htmlInCanvasContext,
	wrapper,
	div,
}: {
	htmlInCanvasContext: HtmlInCanvasContext;
	wrapper: HTMLDivElement;
	div: HTMLDivElement;
}) => {
	const {layoutCanvas} = htmlInCanvasContext;
	setDrawableParent(htmlInCanvasContext, div, false);
	layoutCanvas.width = 0;
	layoutCanvas.height = 0;
	wrapper.removeChild(layoutCanvas);
};
