import {EditorInternals} from '@remotion/sdk';
import {SELECTED_OUTLINE_SNAP_COLOR} from '../helpers/colors';

export type {
	EditorOutlineSnapAxis as SelectedOutlineSnapAxis,
	EditorOutlineSnapEdge as SelectedOutlineSnapEdge,
	EditorOutlineSnapPoint as SelectedOutlineSnapPoint,
	EditorOutlineSnapResult as SelectedOutlineSnapResult,
	EditorOutlineSnapTarget as SelectedOutlineSnapTarget,
	EditorOutlineSnapTargetType as SelectedOutlineSnapTargetType,
} from '@remotion/sdk';

export const {
	editorOutlineSnapThresholdPx: selectedOutlineSnapThresholdPx,
	findEditorOutlineSnap: findSelectedOutlineSnap,
	getEditorOutlineSnapTargets: getSelectedOutlineSnapTargets,
}: typeof EditorInternals = EditorInternals;

export const selectedOutlineSnapIndicatorColor = SELECTED_OUTLINE_SNAP_COLOR;
