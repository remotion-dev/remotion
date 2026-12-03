import type {LogLevel} from 'remotion';
import type {InternalState} from '../internal-state';
import {parseBorderRadius, setBorderRadius} from './border-radius';
import {setClipPath} from './clip-path';
import {drawBackground} from './draw-background';
import {drawBorder} from './draw-border';
import {drawBorderRadius} from './draw-box-shadow';
import {drawOutline} from './draw-outline';
import type {DrawFn} from './drawn-fn';
import {setFilter} from './filter';
import {setOpacity} from './opacity';
import {setOverflowHidden} from './overflow';
import {setTransform} from './transform';

export const drawElement = async ({
	rect,
	computedStyle,
	context,
	draw,
	opacity,
	totalMatrix,
	hasCssTransform,
	parentRect,
	logLevel,
	element,
	internalState,
	scale,
	hidden = false,
}: {
	rect: DOMRect;
	computedStyle: CSSStyleDeclaration;
	context: OffscreenCanvasRenderingContext2D;
	opacity: number;
	totalMatrix: DOMMatrix;
	hasCssTransform: boolean;
	draw: DrawFn;
	parentRect: DOMRect;
	logLevel: LogLevel;
	element: HTMLElement | SVGElement;
	internalState: InternalState;
	scale: number;
	hidden?: boolean;
}) => {
	const {backgroundImage, backgroundColor, backgroundClip} = computedStyle;
	const borderRadius = parseBorderRadius({
		borderRadius: computedStyle.borderRadius,
		width: rect.width,
		height: rect.height,
	});

	const finishTransform = setTransform({
		ctx: context,
		transform: totalMatrix,
		parentRect,
		scale,
	});

	const finishClipPath = setClipPath({
		ctx: context,
		clipPath: computedStyle.clipPath,
		element,
		rect,
	});

	const finishOpacity = setOpacity({
		ctx: context,
		opacity,
	});

	const finishFilter = setFilter({
		ctx: context,
		filter: computedStyle.filter,
	});

	if (!hidden) {
		// Draw box shadow before border radius clip and background
		drawBorderRadius({
			ctx: context,
			computedStyle,
			rect,
			borderRadius,
			inset: false,
		});
		let finishBorderRadius = setBorderRadius({
			ctx: context,
			rect,
			borderRadius,
			forceClipEvenWhenZero: false,
			computedStyle,
			backgroundClip,
		});

		await drawBackground({
			hasCssTransform,
			backgroundImage,
			context,
			rect,
			backgroundColor,
			backgroundClip,
			element,
			logLevel,
			internalState,
			computedStyle,
			offsetLeft: parentRect.left,
			offsetTop: parentRect.top,
			scale,
		});

		if (computedStyle.boxShadow.includes('inset')) {
			finishBorderRadius();

			drawBorderRadius({
				ctx: context,
				computedStyle,
				rect,
				borderRadius,
				inset: true,
			});

			finishBorderRadius = setBorderRadius({
				ctx: context,
				rect,
				borderRadius,
				forceClipEvenWhenZero: false,
				computedStyle,
				backgroundClip,
			});
		}

		await draw({dimensions: rect, computedStyle, contextToDraw: context});

		finishBorderRadius();

		drawBorder({
			ctx: context,
			rect,
			borderRadius,
			computedStyle,
		});

		// Drawing outline ignores overflow: hidden, finishing it and starting a new one for the outline
		drawOutline({
			ctx: context,
			rect,
			borderRadius,
			computedStyle,
		});
	}

	const finishOverflowHidden = setOverflowHidden({
		ctx: context,
		rect,
		borderRadius,
		overflowHidden: computedStyle.overflow === 'hidden',
		computedStyle,
		backgroundClip,
	});

	finishTransform();

	return {
		cleanupAfterChildren: () => {
			// overflow: hidden saves the canvas state after filter and opacity are set.
			// Restore it first so it does not reapply those values after they are reset.
			finishOverflowHidden();
			finishFilter();
			finishOpacity();
			finishClipPath();
		},
	};
};
