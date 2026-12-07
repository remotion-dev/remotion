import type {LogLevel} from 'remotion';
import {HtmlInCanvas, Internals} from 'remotion';
import {compose} from './compose';
import {splitAtTopLevel} from './drawing/background-image-rect';
import {canApplyCssTransforms} from './drawing/calculate-transforms';
import {makeDOMMatrix} from './drawing/make-dom-matrix';
import {containsUrlMaskImage} from './drawing/mask-image';
import type {HtmlInCanvasContext} from './html-in-canvas';
import {
	containsLayoutSubtreeCanvas,
	drawWithHtmlInCanvas,
} from './html-in-canvas';
import type {InternalState} from './internal-state';

export type HtmlInCanvasLayerOutcome =
	| {native: true}
	| {native: false; reason: string; shouldWarn: boolean; paintTimedOut?: true};

const hasNode3dTransform = (
	node: HTMLElement | SVGElement,
	style: CSSStyleDeclaration,
) => {
	if (!canApplyCssTransforms({element: node, computedStyle: style})) {
		return false;
	}

	if (
		style.transform &&
		style.transform !== 'none' &&
		!makeDOMMatrix(style.transform).is2D
	) {
		return true;
	}

	if (
		style.rotate &&
		style.rotate !== 'none' &&
		splitAtTopLevel(style.rotate.trim(), ' ').filter(Boolean).length > 1
	) {
		return true;
	}

	if (
		style.translate &&
		style.translate !== 'none' &&
		splitAtTopLevel(style.translate.trim(), ' ').filter(Boolean).length === 3
	) {
		return true;
	}

	if (
		style.scale &&
		style.scale !== 'none' &&
		splitAtTopLevel(style.scale.trim(), ' ').filter(Boolean).length === 3
	) {
		return true;
	}

	return false;
};

const contains3dTransform = (element: HTMLElement) => {
	const styles = new WeakMap<Element, CSSStyleDeclaration>();
	const readStyle = (node: Element) => {
		const cached = styles.get(node);
		if (cached) {
			return cached;
		}

		const computed = getComputedStyle(node);
		styles.set(node, computed);
		return computed;
	};

	for (const node of [element, ...element.querySelectorAll('*')]) {
		if (!(node instanceof HTMLElement || node instanceof SVGElement)) {
			continue;
		}

		const style = readStyle(node);
		if (!hasNode3dTransform(node, style)) {
			continue;
		}

		let visible = true;
		for (
			let ancestor: Element | null = node;
			ancestor !== null;
			ancestor = ancestor.parentElement
		) {
			const ancestorStyle = readStyle(ancestor);
			if (
				ancestorStyle.display === 'none' ||
				(ancestorStyle.display !== 'contents' &&
					parseFloat(ancestorStyle.opacity) === 0)
			) {
				visible = false;
				break;
			}

			if (ancestor === element) {
				break;
			}
		}

		if (visible) {
			return true;
		}
	}

	return false;
};

export const createLayer = async ({
	element,
	scale,
	logLevel,
	internalState,
	onlyBackgroundClipText,
	cutout,
	transparent,
	htmlInCanvasContext,
	onHtmlInCanvasLayerOutcome,
	waitForPageResponsiveness,
	onlyRoot,
}: {
	element: HTMLElement | SVGElement;
	scale: number;
	logLevel: LogLevel;
	internalState: InternalState;
	onlyBackgroundClipText: boolean;
	cutout: DOMRect;
	transparent: boolean;
	htmlInCanvasContext?: HtmlInCanvasContext | null;
	onHtmlInCanvasLayerOutcome?: (outcome: HtmlInCanvasLayerOutcome) => void;
	waitForPageResponsiveness: (() => Promise<void>) | null;
	onlyRoot: boolean;
}) => {
	const scaledWidth = Math.ceil(cutout.width * scale);
	const scaledHeight = Math.ceil(cutout.height * scale);

	if (
		!onlyBackgroundClipText &&
		element instanceof HTMLElement &&
		htmlInCanvasContext &&
		!htmlInCanvasContext.paintTimedOut &&
		onHtmlInCanvasLayerOutcome
	) {
		if (containsUrlMaskImage(element)) {
			onHtmlInCanvasLayerOutcome({
				native: false,
				reason:
					'URL masks are loaded by the built-in DOM composer to guarantee deterministic rendering.',
				shouldWarn: false,
			});
		} else if (contains3dTransform(element)) {
			onHtmlInCanvasLayerOutcome({
				native: false,
				reason:
					'The composition contains a CSS 3D transform. The built-in DOM composer is used to preserve perspective and plane depth.',
				shouldWarn: false,
			});
		} else if (
			containsLayoutSubtreeCanvas(element) &&
			!HtmlInCanvas.isNestingSupported()
		) {
			onHtmlInCanvasLayerOutcome({
				native: false,
				reason:
					'The composition contains an <HtmlInCanvas> element. Nested HTML-in-canvas capture requires Chrome 157 or newer, so the built-in DOM composer is used.',
				shouldWarn: false,
			});
		} else {
			try {
				const offCtx = await drawWithHtmlInCanvas({
					htmlInCanvasContext,
					element,
					scaledWidth,
					scaledHeight,
					signal: internalState.rasterImageLoaderState.signal,
					transparent,
					timeoutInMilliseconds:
						internalState.rasterImageLoaderState.timeoutInMilliseconds,
				});
				onHtmlInCanvasLayerOutcome({native: true});
				return offCtx;
			} catch (err) {
				if (internalState.rasterImageLoaderState.signal?.aborted) {
					throw err;
				}

				const detail = err instanceof Error ? err.message : JSON.stringify(err);
				onHtmlInCanvasLayerOutcome({
					native: false,
					reason: `drawElementImage failed (${detail}); falling back to the built-in DOM composer.`,
					shouldWarn: true,
					...(htmlInCanvasContext.paintTimedOut ? {paintTimedOut: true} : {}),
				});
				Internals.Log.verbose(
					{logLevel, tag: '@remotion/web-renderer'},
					'HTML-in-canvas capture failed, falling back to software compose',
					err,
				);
			}
		}
	}

	const canvas = new OffscreenCanvas(scaledWidth, scaledHeight);
	const context = canvas.getContext('2d', {alpha: transparent});

	if (!context) {
		throw new Error('Could not get context');
	}

	// WebKit may retain alpha despite the context option. Initialize the opaque
	// backdrop explicitly; intermediate layers explicitly retain alpha.
	if (!transparent) {
		context.fillRect(0, 0, scaledWidth, scaledHeight);
	}

	await compose({
		element,
		context,
		logLevel,
		parentRect: cutout,
		internalState,
		onlyBackgroundClipText,
		scale,
		waitForPageResponsiveness,
		onlyRoot,
	});

	return context;
};
