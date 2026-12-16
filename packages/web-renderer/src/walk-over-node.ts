import type {LogLevel} from 'remotion';
import type {TransformStyleCache} from './drawing/calculate-transforms';
import {drawDomElement} from './drawing/draw-dom-element';
import type {ProcessNodeReturnValue} from './drawing/process-node';
import {processNode} from './drawing/process-node';
import {drawTextWithSvg} from './drawing/text/draw-text-with-svg';
import {handleTextNode} from './drawing/text/handle-text-node';
import type {InternalState} from './internal-state';

export const walkOverNode = async ({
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
	splitAcrossPaint,
}: {
	node: Node;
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
	splitAcrossPaint: boolean;
}): Promise<ProcessNodeReturnValue> => {
	if (node instanceof HTMLElement || node instanceof SVGElement) {
		const options = {
			element: node,
			splitAcrossPaint,
			context,
			draw: drawDomElement(node, internalState.visibility),
			logLevel,
			parentRect,
			internalState,
			rootElement,
			scale,
			waitForPageResponsiveness,
			transformStyleCache,
			isolatedElements,
		};
		if (
			!(node instanceof HTMLElement) ||
			!node.hasChildNodes() ||
			onlyBackgroundClipText
		) {
			return processNode({...options, drawContent: null});
		}

		let paintedText = false;
		const result = await processNode({
			...options,
			drawContent: async (args) => {
				if (
					(args.computedStyle.writingMode !== 'horizontal-tb' ||
						(args.computedStyle.textDecorationLine.includes('underline') &&
							args.computedStyle.textDecorationSkipInk !== 'none')) &&
					args.computedStyle.backgroundClip !== 'text' &&
					!node.matches('canvas,video,audio,iframe,object,select,textarea') &&
					(['block', 'inline-block', 'flow-root'].includes(
						args.computedStyle.display,
					) ||
						(['flex', 'inline-flex'].includes(args.computedStyle.display) &&
							Array.from(node.children).every(
								(child) => getComputedStyle(child).display === 'none',
							)))
				) {
					paintedText = await drawTextWithSvg({
						block: node,
						rootElement,
						parentRect,
						contextToDraw: args.contextToDraw,
					});
				}
			},
		});
		if (paintedText && result.type === 'continue') {
			result.cleanupAfterChildren?.();
			return {type: 'captured-subtree'};
		}

		return result;
	}

	if (node instanceof Text) {
		return handleTextNode({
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
		});
	}

	throw new Error('Unknown node type');
};
