import type {LogLevel} from 'remotion';
import type {InternalState} from '../../internal-state';
import {
	hasFractionalScroll,
	type TransformStyleCache,
} from '../calculate-transforms';
import {isFlexOrGridContainer} from '../isolation';
import type {ProcessNodeReturnValue} from '../process-node';
import {processNode} from '../process-node';
import {drawText} from './draw-text';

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
	isolatedElements,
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
	isolatedElements: WeakSet<Element>;
}): Promise<ProcessNodeReturnValue> => {
	const span = document.createElement('span');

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
			preserveBaseline: internalState.backdropRoot?.rotated
				? internalState.backdropRoot.preserveBaseline ||
					hasFractionalScroll(span, internalState.backdropRoot.element, 'both')
				: (internalState.backdropRoot?.preserveBaseline ?? null),
			layerTop: null,
			pivotX: internalState.backdropRoot?.textLeft ?? null,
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
			textMeasurement,
			context,
			element: span,
			draw: drawText({
				rootElement: scrollRoot,
				textMeasurement,
				span,
				logLevel,
				onlyBackgroundClipText,
				parentRect,
				scale,
				gradient,
			}),
			logLevel,
			drawContent: null,
			parentRect,
			// Ignore filters targeting the measurement span without changing
			// its attributes or the selectors that match it.
			internalState: {...internalState, filteredLayer: span},
			rootElement,
			scale,
			waitForPageResponsiveness,
			transformStyleCache,
			isolatedElements,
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
