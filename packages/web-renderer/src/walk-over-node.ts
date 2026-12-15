import type {LogLevel} from 'remotion';
import type {TransformStyleCache} from './drawing/calculate-transforms';
import {drawDomElement} from './drawing/draw-dom-element';
import type {ProcessNodeReturnValue} from './drawing/process-node';
import {processNode} from './drawing/process-node';
import {drawVerticalText} from './drawing/text/draw-vertical-text';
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
}): Promise<ProcessNodeReturnValue> => {
	if (node instanceof HTMLElement || node instanceof SVGElement) {
		const draw = drawDomElement(node);
		let paintedText = false;
		const result = await processNode({
			element: node,
			context,
			draw: async (args) => {
				await draw(args);
				if (
					node instanceof HTMLElement &&
					node.hasChildNodes() &&
					!node.matches('canvas,video,audio,iframe,object,select,textarea') &&
					!onlyBackgroundClipText &&
					args.computedStyle.writingMode !== 'horizontal-tb' &&
					args.computedStyle.backgroundClip !== 'text' &&
					['block', 'inline-block', 'flow-root'].includes(
						args.computedStyle.display,
					)
				) {
					paintedText = await drawVerticalText({
						block: node,
						parentRect,
						contextToDraw: args.contextToDraw,
					});
				}
			},
			logLevel,
			parentRect,
			internalState,
			rootElement,
			scale,
			waitForPageResponsiveness,
			transformStyleCache,
			isolatedElements,
		});
		if (paintedText && result.type === 'continue') {
			result.cleanupAfterChildren?.();
			return {type: 'skip-children'};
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
