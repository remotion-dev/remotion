import {CanvasInternals, type CanvasOutlineSnapTarget} from '@remotion/sdk';
import {SELECTED_OUTLINE_SNAP_COLOR} from '../helpers/colors';
import type {Guide} from '../state/editor-guides';

export type {
	CanvasOutlineSnapAxis as SelectedOutlineSnapAxis,
	CanvasOutlineSnapEdge as SelectedOutlineSnapEdge,
	CanvasOutlineSnapPoint as SelectedOutlineSnapPoint,
	CanvasOutlineSnapResult as SelectedOutlineSnapResult,
	CanvasOutlineSnapTarget as SelectedOutlineSnapTarget,
	CanvasOutlineSnapTargetType as SelectedOutlineSnapTargetType,
} from '@remotion/sdk';

export const {
	canvasOutlineSnapThresholdPx: selectedOutlineSnapThresholdPx,
	findCanvasOutlineSnap: findSelectedOutlineSnap,
}: typeof CanvasInternals = CanvasInternals;

export const getSelectedOutlineSnapTargets = ({
	compositionHeight,
	compositionWidth,
	guides,
}: {
	readonly compositionHeight: number;
	readonly compositionWidth: number;
	readonly guides: readonly Guide[];
}): readonly CanvasOutlineSnapTarget[] => [
	...CanvasInternals.getCanvasOutlineSnapTargets({
		compositionHeight,
		compositionWidth,
	}),
	...guides
		.filter((guide) => guide.show)
		.map(
			(guide): CanvasOutlineSnapTarget => ({
				axis: guide.orientation === 'vertical' ? 'x' : 'y',
				position: guide.position,
				type: 'custom',
			}),
		),
];

export const selectedOutlineSnapIndicatorColor = SELECTED_OUTLINE_SNAP_COLOR;
