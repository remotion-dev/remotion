import {createsStackingContext} from './drawing/isolation';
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
	beginDomComposition: (() => Disposable) | null;
};

/**
 * Sets up a persistent drawable canvas for native frames.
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
	div.setAttribute('drawable', '');
	wrapper.removeChild(div);
	layoutCanvas.appendChild(div);
	wrapper.appendChild(layoutCanvas);

	return {
		layoutCanvas,
		ctx: maybeCtx,
		wasDrawable,
		paintTimedOut: false,
		beginDomComposition: null,
	};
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

// Chrome rasterizes an opaque stage with positioned content into the
// enclosing device pixels. A single solid-color layer keeps fractional
// coverage instead, so leave it and translucent stages alone.
const getStageColor = (root: HTMLElement) => {
	const stage = root.firstElementChild;
	if (
		!(stage instanceof HTMLDivElement) ||
		stage.querySelector('canvas, video') ||
		root.childElementCount !== 1 ||
		!stage.childElementCount
	)
		return null;
	const style = getComputedStyle(stage);
	if (
		!style.backgroundColor.startsWith('rgb(') ||
		style.backgroundImage !== 'none' ||
		style.visibility !== 'visible' ||
		style.borderRadius !== '0px' ||
		style.backgroundClip !== 'border-box' ||
		style.clip !== 'auto' ||
		createsStackingContext(stage)
	)
		return null;
	const rect = stage.getBoundingClientRect();
	if (
		rect.left !== 0 ||
		rect.top !== 0 ||
		rect.width !== root.offsetWidth ||
		rect.height !== root.offsetHeight
	)
		return null;
	for (const child of stage.children) {
		const overlay = getComputedStyle(child);
		if (
			!(child instanceof HTMLDivElement) ||
			overlay.position !== 'absolute' ||
			overlay.visibility !== 'visible' ||
			!overlay.backgroundColor.startsWith('rgb(') ||
			createsStackingContext(child)
		)
			continue;
		const box = child.getBoundingClientRect();
		if (
			box.width &&
			box.height &&
			box.left >= 0 &&
			box.top >= 0 &&
			box.right <= rect.right &&
			box.bottom <= rect.bottom
		)
			return style.backgroundColor;
	}

	return null;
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

	// Round the backing store only. Stretching the paint record to the
	// next whole pixel shifts edges throughout an odd-sized composition.
	const width = Math.ceil(scaledWidth);
	const height = Math.ceil(scaledHeight);
	if (layoutCanvas.width !== width || layoutCanvas.height !== height) {
		layoutCanvas.width = width;
		layoutCanvas.height = height;
	}

	// Chrome 158/159 also need position corrections for authored canvases.
	const legacyFit = /Chrom(?:e|ium)\/15[89]\./.test(
		element.ownerDocument.defaultView?.navigator.userAgent ?? '',
	);
	using _canvases = signal?.aborted
		? null
		: prepareFittedCanvases(element, scale ?? 1, legacyFit ? 'all' : 'video');
	await waitForPaint(
		htmlInCanvasContext,
		signal,
		timeoutInMilliseconds ?? NATIVE_PAINT_TIMEOUT_MS,
	);

	ctx.reset();
	if (width !== scaledWidth || height !== scaledHeight) {
		const color = getStageColor(element);
		if (color) {
			ctx.fillStyle = color;
			if (width !== scaledWidth) ctx.fillRect(width - 1, 0, 1, height);
			if (height !== scaledHeight) ctx.fillRect(0, height - 1, width, 1);
		}
	}

	ctx.drawElementImage(element, 0, 0, scaledWidth, scaledHeight);

	const offscreen = new OffscreenCanvas(width, height);
	const offCtx = offscreen.getContext('2d', {alpha: transparent});
	if (!offCtx) {
		throw new Error('Could not get offscreen context');
	}

	if (!transparent) {
		offCtx.fillRect(0, 0, width, height);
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
	const {layoutCanvas, wasDrawable} = htmlInCanvasContext;
	wrapper.appendChild(div);
	layoutCanvas.width = 0;
	layoutCanvas.height = 0;
	wrapper.removeChild(layoutCanvas);
	if (!wasDrawable) {
		div.removeAttribute('drawable');
	}
};
