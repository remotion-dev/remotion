import {
	EditorInternals,
	type CanvasLayerRotation,
	type CanvasLayerScale,
	type CanvasOutlineCrop,
	type CanvasOutlineLayoutTarget,
	type CanvasSelectableOutline,
	type SelectedOutlineCropDragTarget,
} from '@remotion/sdk';
import type {
	CanUpdateSequencePropStatusKeyframed,
	CanUpdateSequencePropStatusStatic,
	InteractivitySchema,
	SequencePropsSubscriptionKey,
} from 'remotion';
import type {ComboboxValue} from './NewComposition/ComboBox';
import type {SelectedOutlineMove} from './selected-outline-move';
import type {KeyframeSourceFrame} from './Timeline/get-timeline-keyframes';

export type {
	SelectedOutlineRotationDragState,
	SelectedOutlineScaleDragState,
} from '@remotion/sdk';

export type SelectedOutlineScale = {
	readonly scale: CanvasLayerScale;
	readonly clientId: string;
};

export type GetSelectedOutlineScale = (
	keys: readonly string[],
) => SelectedOutlineScale | null;

export type SelectedOutlineRotation = {
	readonly rotation: CanvasLayerRotation;
	readonly clientId: string;
};

export type GetSelectedOutlineRotation = (
	keys: readonly string[],
) => SelectedOutlineRotation | null;

export type SelectedOutlineContextMenuOpenResult =
	| false
	| readonly ComboboxValue[];

export type SelectedOutlineContextMenuOpenHandler = () =>
	| SelectedOutlineContextMenuOpenResult
	| Promise<SelectedOutlineContextMenuOpenResult>;

export type SelectedOutlineLayoutTarget = CanvasOutlineLayoutTarget & {
	readonly selectedForCrop: boolean;
	readonly selectedForRotation: boolean;
	readonly selectedForTransformOrigin: boolean;
	readonly selectedForUvHandles: boolean;
	readonly transformOriginValue: string;
	readonly crop: CanvasOutlineCrop;
};

export type SelectedOutlineTarget = SelectedOutlineLayoutTarget & {
	readonly canCrop: boolean;
	readonly pathDrag: SelectedOutlinePathDragTarget | null;
	readonly cropDrag: SelectedOutlineCropDragTarget | null;
	readonly canScale: boolean;
	readonly rotationDrag: CanvasLayerRotation['layers'][number] | null;
	readonly transformOriginDrag: SelectedOutlineTransformOriginDragTarget | null;
};

export type SelectedOutlinePathDragTarget = {
	readonly clientId: string;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly propStatus:
		| CanUpdateSequencePropStatusStatic
		| CanUpdateSequencePropStatusKeyframed;
	readonly schema: InteractivitySchema;
	readonly sourceFrame: KeyframeSourceFrame;
};

export const {
	canEditSelectedOutlineCrop,
	cropFieldKeys,
}: typeof EditorInternals = EditorInternals;

export type {
	SelectedOutlineCropDragTarget,
	SelectedOutlineCropEdge,
	SelectedOutlineCropField,
	SelectedOutlineCropFieldKey,
	SelectedOutlineCropHandle,
} from '@remotion/sdk';

export type SelectedOutlineSelection =
	| {readonly type: 'empty'}
	| {readonly type: 'guides-only'}
	| {readonly type: 'fullscreen'}
	| {readonly type: 'selection-disabled'}
	| {readonly type: 'preview-unavailable'}
	| {readonly type: 'outlines-hidden'}
	| {readonly type: 'non-visual'}
	| {readonly type: 'not-editable'}
	| ({readonly type: 'visual'} & SelectedOutlineMove);

export type SelectedOutlineTransformOriginDragTarget = {
	readonly clientId: string;
	readonly keyframeDisplayOffset: number;
	readonly keyframePlaybackRate: number;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly originDefault: string | undefined;
	readonly originPropStatus:
		| CanUpdateSequencePropStatusStatic
		| CanUpdateSequencePropStatusKeyframed;
	readonly originValue: string;
	readonly rotateValue: string;
	readonly scaleValue: number | string;
	readonly schema: InteractivitySchema;
	readonly sourceFrame: KeyframeSourceFrame;
	readonly translateDefault: string | undefined;
	readonly translatePropStatus:
		| CanUpdateSequencePropStatusStatic
		| CanUpdateSequencePropStatusKeyframed;
	readonly translateValue: string;
};

export type SequenceWithSelectedOutline = CanvasSelectableOutline;

export const translateFieldKey = 'style.translate';
export const scaleFieldKey = 'style.scale';
export const rotateFieldKey = 'style.rotate';
export const transformOriginFieldKey = 'style.transformOrigin';

export const outlineContainer: React.CSSProperties = {
	position: 'absolute',
	inset: 0,
	pointerEvents: 'none',
	overflow: 'visible',
};
