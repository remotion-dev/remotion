import type {LogLevel} from 'remotion';
import type {TransformStyleCache} from './drawing/calculate-transforms';
import type {ProcessNodeReturnValue} from './drawing/process-node';
import {processNode} from './drawing/process-node';
import {drawTextWithSvg} from './drawing/text/draw-text-with-svg';
import {handleTextNode} from './drawing/text/handle-text-node';
import {setTransform} from './drawing/transform';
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
	precedingFloats,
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
	precedingFloats: WeakMap<Element, boolean>;
	splitAcrossPaint: boolean;
}): Promise<ProcessNodeReturnValue> => {
	if (node instanceof HTMLElement || node instanceof SVGElement) {
		const command = internalState.displayList?.boxes.get(node);
		const options = {
			element: node,
			splitAcrossPaint,
			context,
			draw: null,
			logLevel,
			parentRect,
			internalState,
			rootElement,
			scale,
			waitForPageResponsiveness,
			transformStyleCache,
		};
		if (
			!(node instanceof HTMLElement) ||
			!node.hasChildNodes() ||
			command?.skipContents ||
			onlyBackgroundClipText
		) {
			return processNode({
				textRun: null,
				...options,
				drawContent: null,
			});
		}

		let paintedText: boolean | null = null;
		const result = await processNode({
			textRun: null,
			...options,
			drawContent: async (args) => {
				if (paintedText !== null) return paintedText;
				if (args.backdrop) {
					const bounds = node.getBoundingClientRect();
					bounds.x += args.backdrop.dx;
					bounds.y += args.backdrop.dy;
					paintedText = await drawTextWithSvg({
						layerOrigin: null,
						snapTranslation: null,
						block: node,
						precedingFloats,
						rootElement: internalState.layoutRoot ?? rootElement,
						parentRect: bounds,
						contextToDraw: args.contextToDraw,
						overflow: {...args.backdrop, context},
					});
					return paintedText;
				}

				if (command?.textLayout) {
					const transform =
						args.computedStyle.writingMode === 'horizontal-tb'
							? args.getTextMatrix()
							: null;
					const previous = transform ? context.getTransform() : null;
					using _restore = previous
						? {[Symbol.dispose]: () => context.setTransform(previous)}
						: null;
					if (transform)
						setTransform({ctx: context, transform, parentRect, scale});
					paintedText = await drawTextWithSvg({
						block: node,
						precedingFloats,
						rootElement: internalState.layoutRoot ?? rootElement,
						parentRect,
						contextToDraw: args.contextToDraw,
						layerOrigin: internalState.layoutRoot
							? internalState.layoutTranslation
							: null,
						snapTranslation:
							scale === 1 &&
							args.computedStyle.writingMode !== 'horizontal-tb' &&
							/Firefox\//.test(navigator.userAgent)
								? args.getVerticalTextTranslation()
								: null,
						overflow: null,
					});
				} else {
					paintedText = false;
				}

				return paintedText;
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
		});
	}

	throw new Error('Unknown node type');
};
