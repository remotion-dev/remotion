import {roundToDecimalPlaces} from '../Timeline/timeline-field-utils';

export type AlignmentDirection =
	| 'left'
	| 'center-h'
	| 'right'
	| 'top'
	| 'center-v'
	| 'bottom';

export const computeAlignmentDelta = ({
	direction,
	elementRect,
	compositionRect,
	scaleX,
	scaleY,
	start,
}: {
	readonly direction: AlignmentDirection;
	readonly elementRect: DOMRect;
	readonly compositionRect: DOMRect;
	readonly scaleX: number;
	readonly scaleY: number;
	readonly start: {readonly x: number; readonly y: number};
}): {deltaX: number; deltaY: number} => {
	let deltaX = 0;
	let deltaY = 0;

	switch (direction) {
		case 'left':
			deltaX = compositionRect.left - elementRect.left;
			break;
		case 'center-h': {
			const compCenter = compositionRect.left + compositionRect.width / 2;
			const elemCenter = elementRect.left + elementRect.width / 2;
			deltaX = compCenter - elemCenter;
			break;
		}

		case 'right':
			deltaX = compositionRect.right - elementRect.right;
			break;
		case 'top':
			deltaY = compositionRect.top - elementRect.top;
			break;
		case 'center-v': {
			const compCenter = compositionRect.top + compositionRect.height / 2;
			const elemCenter = elementRect.top + elementRect.height / 2;
			deltaY = compCenter - elemCenter;
			break;
		}

		case 'bottom':
			deltaY = compositionRect.bottom - elementRect.bottom;
			break;
		default:
			break;
	}

	return {
		deltaX:
			deltaX === 0
				? 0
				: roundToDecimalPlaces(start.x + deltaX / scaleX, 3) - start.x,
		deltaY:
			deltaY === 0
				? 0
				: roundToDecimalPlaces(start.y + deltaY / scaleY, 3) - start.y,
	};
};
