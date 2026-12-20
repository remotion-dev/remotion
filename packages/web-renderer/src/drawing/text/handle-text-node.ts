import type {LogLevel} from 'remotion';
import type {InternalState} from '../../internal-state';
import type {TransformStyleCache} from '../calculate-transforms';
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
	parent.insertBefore(span, node);
	span.appendChild(node);

	try {
		const scrollRoot =
			internalState.layoutTranslation.scrollRoot ?? rootElement;
		const textMeasurement = {
			// A carried pivot already accounts for scrolling outside this layer.
			scrollRoot: internalState.textPivotY === null ? scrollRoot : rootElement,
			preserveBaseline: null,
			layerTop: null,
			pivotY: internalState.textPivotY,
			individualY: 0,
			upscaled: scale > 1,
			disableTextSnap: internalState.disableTextSnap,
			translatedTextLayer: internalState.translatedTextLayer,
			onlyBackgroundClipText,
		};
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
			}),
			logLevel,
			drawContent: null,
			parentRect,
			internalState,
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
			parent.removeChild(span);
		}
	}
};
