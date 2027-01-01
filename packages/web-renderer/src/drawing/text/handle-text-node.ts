import type {LogLevel} from 'remotion';
import type {InternalState} from '../../internal-state';
import type {TransformStyleCache} from '../calculate-transforms';
import {isFlexOrGridContainer} from '../isolation';
import type {ProcessNodeReturnValue} from '../process-node';
import {processNode} from '../process-node';

// Anonymous text inherits its formatting from the layout parent. A
// measurement wrapper must not acquire layout or paint from span rules.
// Install one rule for the frame without adding inline styles to the DOM.
export const prepareTextMeasurements = (element: Element) => {
	const tree = element.getRootNode();
	if (!(tree instanceof Document || tree instanceof ShadowRoot)) return null;
	const sheet = new element.ownerDocument.defaultView!.CSSStyleSheet();
	sheet.replaceSync(`
		span[data-remotion-text-measurement] {
			all: unset !important;
			direction: inherit !important;
			unicode-bidi: normal !important;
		}
		span[data-remotion-text-measurement]::before,
		span[data-remotion-text-measurement]::after {content: none !important}
	`);
	tree.adoptedStyleSheets.push(sheet);
	return {
		[Symbol.dispose]() {
			const index = tree.adoptedStyleSheets.indexOf(sheet);
			if (index !== -1) tree.adoptedStyleSheets.splice(index, 1);
		},
	};
};

export const handleTextNode = async ({
	node,
	context,
	logLevel,
	parentRect,
	internalState,
	rootElement,
	onlyBackgroundClipText,
	scale,
	waitForPageResponsiveness,
	transformStyleCache,
}: {
	node: Text;
	context: OffscreenCanvasRenderingContext2D;
	logLevel: LogLevel;
	parentRect: DOMRect;
	internalState: InternalState;
	rootElement: HTMLElement | SVGElement;
	onlyBackgroundClipText: boolean;
	scale: number;
	waitForPageResponsiveness: (() => Promise<void>) | null;
	transformStyleCache: TransformStyleCache;
}): Promise<ProcessNodeReturnValue> => {
	const span = node.ownerDocument.createElement('span');
	span.setAttribute('data-remotion-text-measurement', '');

	const parent = node.parentNode;
	if (!parent) {
		throw new Error('Text node has no parent');
	}

	// The measurement span was not present during the visibility walk.
	if (
		node.parentElement &&
		(internalState.visibility.get(node.parentElement) ?? 'visible') !==
			'visible'
	)
		return {type: 'skip-children'};
	// React can split a single anonymous flex or grid item at each
	// interpolation. Measuring one piece at a time introduces extra gaps.
	const grouped =
		(node.previousSibling instanceof Text ||
			node.nextSibling instanceof Text) &&
		isFlexOrGridContainer(node.parentElement);
	if (grouped && node.previousSibling instanceof Text) {
		return {type: 'skip-children'};
	}

	const rest: Text[] = [];
	if (grouped) {
		let next = node.nextSibling;
		while (next instanceof Text) {
			rest.push(next);
			next = next.nextSibling;
		}
	}

	parent.insertBefore(span, node);
	span.appendChild(node);
	if (grouped) {
		for (const piece of rest) span.appendChild(piece);
		// The line breaker expects a single text child. Keep the originals
		// intact so React can update the same nodes on the next frame.
		span.replaceChildren(document.createTextNode(span.textContent ?? ''));
	}

	try {
		const scrollRoot =
			internalState.layoutTranslation.scrollRoot ?? rootElement;
		const textMeasurement = {
			scrollRoot,
			preserveBaseline: null,
			layerTop: null,
			pivotY: internalState.textPivotY,
			pivotRoot: internalState.textPivotRoot,
			individualY: 0,
			upscaled: scale > 1,
			disableTextSnap: internalState.disableTextSnap,
			translatedTextLayer: internalState.translatedTextLayer,
			onlyBackgroundClipText,
		};
		// A nested mask walk must leave the foreground gradient for the
		// original text run.
		const gradient = onlyBackgroundClipText
			? null
			: (internalState.textGradients.get(node) ?? null);
		if (gradient) internalState.textGradients.delete(node);
		return await processNode({
			splitAcrossPaint: false,
			textRun: {
				textMeasurement,
				rootElement: scrollRoot,
				span,
				onlyBackgroundClipText,
				gradient,
			},
			context,
			element: span,
			draw: null,
			logLevel,
			drawContent: null,
			parentRect,
			internalState,
			rootElement,
			scale,
			waitForPageResponsiveness,
			transformStyleCache,
		});
	} finally {
		// Undo the layout manipulation
		if (span.parentNode === parent) {
			parent.insertBefore(node, span);
			for (const piece of rest) parent.insertBefore(piece, span);
			parent.removeChild(span);
		}
	}
};
