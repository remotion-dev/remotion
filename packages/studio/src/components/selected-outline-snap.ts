import {EditorInternals} from '@remotion/sdk';
import {SELECTED_OUTLINE_SNAP_COLOR} from '../helpers/colors';

export type {CanvasOutlineSnapPoint as SelectedOutlineSnapPoint} from '@remotion/sdk';

export const {
	findCanvasOutlineSnap: findSelectedOutlineSnap,
	getCanvasOutlineSnapTargets: getSelectedOutlineSnapTargets,
}: typeof EditorInternals = EditorInternals;

export const selectedOutlineSnapIndicatorColor = SELECTED_OUTLINE_SNAP_COLOR;
