import * as internals from './editor-internals';

export const EditorInternals = internals;
export {Canvas} from './canvas';
export type {CanvasInteraction, CanvasProps} from './canvas';
export {createEditorController, useEditorController} from './editor-controller';
export type {
	EditorController,
	EditorOptimisticValuesController,
	EditorOptimisticValuesSetOptions,
} from './editor-controller';
export type {EditorOptimisticValue} from './optimistic-value';
export {connectEditorController} from './connect-editor-controller';
export type {
	EditorControllerConnection,
	EditorControllerPort,
} from './connect-editor-controller';
export {remapEditorSelection} from './sequence-node-path-remapping';
export type {EditorSequenceNodePathRemapping} from './sequence-node-path-remapping';
export {
	createEditorHoverController,
	useEditorHover,
	useEditorSequenceHover,
} from './hover';
export type {
	EditorHover,
	EditorHoverController,
	EditorSequenceHoverOptions,
} from './hover';
export {getEditorMarkers} from './markers';
export type {EditorMarker} from './markers';
export {findEditorLayers} from './find-layers';
export {
	getEditorSequenceNodePathInfo,
	getEditorSequenceSourceLocation,
} from './sequence-node-path';
export type {
	EditorSequenceNodePathResolver,
	EditorSequenceSourceLocation,
} from './sequence-node-path';
export {
	createEditorSelectionController,
	getEditorSelectionItemKey,
	useEditorSelection,
} from './selection';
export type {
	EditorSelectionController,
	EditorSelectionInteraction,
	EditorSelectionItem,
	EditorSelectionMode,
	EditorSelectionSelectOptions,
	EditorSelectionSnapshot,
} from './selection';
export {getEditorSequenceReorderInsertionIndex} from './sequence-reorder';
export {getEditorSequenceActions} from './sequence-actions';
export type {EditorSequenceActions} from './sequence-actions';
export {getEditorSequenceSplit} from './sequence-split';
export type {EditorSequenceSplit} from './sequence-split';
export type {EditorSequenceSplitReason} from './sequence-actions';
export {getTimelineLayerMove} from './timeline-layer-move';
export type {
	TimelineLayerMove,
	TimelineLayerMoveResult,
} from './timeline-layer-move';
export type {TimelineLayerMoveReason} from './sequence-actions';
export {getTimelineLayerTrim} from './timeline-layer-trim';
export type {
	TimelineLayerTrim,
	TimelineLayerTrimResult,
} from './timeline-layer-trim';
export type {TimelineLayerTrimReason} from './sequence-actions';
export {
	getCanvasLayerMove,
	getCanvasLayerMoveChanges,
	getCanvasNudgeDelta,
} from './canvas-layer-move';
export type {CanvasLayerMove, CanvasLayerMoveReason} from './canvas-layer-move';
export {startCanvasLayerDrag} from './canvas-layer-drag';
export {
	getCanvasLayerScale,
	getCanvasLayerScaleEdge,
	startCanvasLayerScaleDrag,
} from './canvas-layer-scale';
export type {
	CanvasLayerScale,
	CanvasLayerScaleEdge,
	CanvasLayerScaleReason,
	CanvasLayerScaledLayers,
	CanvasOutlineEdge,
} from './canvas-layer-scale';
export {
	getCanvasLayerRotation,
	getCanvasLayerRotationPivot,
	startCanvasLayerRotationDrag,
} from './canvas-layer-rotation';
export type {
	CanvasLayerRotation,
	CanvasLayerRotationReason,
} from './canvas-layer-rotation';
export {
	getCanvasLayerCrop,
	startCanvasLayerCropDrag,
} from './canvas-layer-crop';
export type {
	CanvasLayerCrop,
	CanvasLayerCropHandle,
	CanvasLayerCropReason,
} from './canvas-layer-crop';
export {getCanvasSelectionHandleMode} from './canvas-handle-mode';
export type {CanvasSelectionHandleMode} from './canvas-handle-mode';
export {useCanvasOutlines} from './use-canvas-outlines';
export type {
	CanvasOutlines,
	CanvasOutlineTargetsOptions,
} from './use-canvas-outlines';
export {getCanvasSelectableOutlines} from './outline-targets';
export {getEditorSequenceTimingLimits} from './sequence-timing-limits';
export type {EditorSequenceTimingLimits} from './sequence-timing-limits';
export type {
	SequenceNodePathInfo,
	EditorLayer,
} from './get-timeline-sequence-sort-key';
export type {
	EditorSequencePropChange,
	EditorSequencePropsChangeHandler,
	EditorSequencePropStatusResolver,
} from './sequence-props-change';
export {getEditorPropStatuses} from './prop-statuses';
export {getEditorPropEdit, getEditorPropReset} from './prop-edit';
export type {
	EditorPropEdit,
	EditorPropReset,
	EditorPropUpdate,
} from './prop-edit';
export {
	getEditorKeyframes,
	getEditorKeyframeSourceFrame,
	getEditorKeyframeToggle,
	getEditorKeyframeValueChange,
	getEditorPropValueAtFrame,
} from './keyframes';
export type {
	EditorKeyframe,
	EditorKeyframeChange,
	EditorKeyframeClamping,
	EditorKeyframeEasing,
	EditorKeyframeOperation,
	EditorKeyframeToggle,
	EditorKeyframeTrack,
} from './keyframes';
export type {EditorKeyframeMove} from './keyframe-move';
export {
	editorKeyframeEasingPresets,
	getEditorKeyframeEasingChange,
	getEditorKeyframeEasingSegments,
	getTimelineKeyframeEasing,
} from './keyframe-easing';
export type {
	EditorKeyframeEasingChangeResult,
	EditorKeyframeEasingPreset,
	EditorKeyframeEasingSegment,
	TimelineKeyframeEasingReason,
	TimelineKeyframeEasingResult,
} from './keyframe-easing';
export {
	areTimelineKeyframeEasingsEqual,
	getTimelineKeyframeEasingFields,
	getTimelineKeyframeEasingFunction,
	getTimelineKeyframeEasingToWrite,
	timelineKeyframeEasingLimits,
} from './keyframe-easing-value';
export type {TimelineKeyframeEasingFields} from './keyframe-easing-value';
export {
	getEditorKeyframeSettings,
	getEditorKeyframeSettingsChange,
} from './keyframe-settings';
export type {EditorKeyframeSettings} from './keyframe-settings';
export {getEditorKeyframeChangeOptimisticValue} from './keyframe-optimistic-value';
export {getTimelineKeyframeDeletions} from './timeline-keyframe-deletion';
export {
	getEffectAddition,
	getEffectCatalog,
	getTimelineEffectDeletion,
	getTimelineEffectDuplication,
	getTimelineEffectReorderSelection,
} from './effects';
export type {
	EffectAddition,
	EffectAdditionReason,
	TimelineEffectDeletion,
	TimelineEffectDeletionOptions,
	TimelineEffectDeletionReason,
	TimelineEffectDuplication,
	TimelineEffectDuplicationOptions,
	TimelineEffectDuplicationReason,
} from './effects';
export {getAssetType} from './asset-type';
export type {AssetType} from './asset-type';
export {getDroppedMediaUrl} from './dropped-media-url';
export {getLayerAddition} from './layer-addition';
export type {LayerAddition} from './layer-addition';
export {
	getTimelineDuplicatedSelection,
	getTimelineLayerDuplication,
} from './timeline-layer-duplication';
export type {
	TimelineLayerDuplication,
	TimelineLayerDuplicationReason,
} from './timeline-layer-duplication';
export {
	getTimelineDeletion,
	getTimelineSelectionAfterDeletion,
} from './timeline-deletion';
export type {
	TimelineDeletion,
	TimelineDeletionReason,
} from './timeline-deletion';
export {
	getTimelineCopy,
	getTimelineCut,
	getTimelinePaste,
} from './timeline-clipboard';
export type {
	TimelineCopy,
	TimelineCopyReason,
	TimelineCut,
	TimelineCutReason,
	TimelinePaste,
	TimelinePasteReason,
} from './timeline-clipboard';
export {
	getTimelineLayerReorderSources,
	getTimelineLayerReorderTarget,
	getTimelineLayerSiblingIndexes,
} from './timeline-layer-reorder';
export type {
	TimelineLayerReorderReason,
	TimelineLayerReorderRow,
	TimelineLayerReorderSources,
	TimelineLayerReorderSourcesResult,
	TimelineLayerReorderTarget,
} from './timeline-layer-reorder';
export {
	getTimelineSeriesReorderSources,
	getTimelineSeriesReorderTarget,
} from './timeline-series-reorder';
export type {
	TimelineSeriesReorderSources,
	TimelineSeriesReorderSourcesResult,
	TimelineSeriesReorderTarget,
} from './timeline-series-reorder';
export type {EffectCatalogItem} from '@remotion/studio-shared';
export {startTimelineKeyframeDrag} from './timeline-keyframe-drag';
export type {
	TimelineKeyframeDragEnd,
	TimelineKeyframeProp,
} from './timeline-keyframe-drag';
export {
	parseEditorTranslate,
	parseEditorTranslateWithUnits,
	serializeEditorTranslate,
	serializeEditorTranslateWithUnits,
} from './translate-value';
export type {
	ParsedTranslate,
	ParsedTranslateWithUnits,
	SerializeEditorTranslateOptions,
	SerializeEditorTranslateWithUnitsOptions,
	TranslateUnit,
} from './translate-value';
export {parseEditorRotation, serializeEditorRotation} from './rotation-value';
export type {
	ParsedRotation,
	SerializeEditorRotationOptions,
} from './rotation-value';
export {parseEditorScale, serializeEditorScale} from './scale-value';
export type {ParsedScale} from './scale-value';
export type {
	CanvasOutline,
	CanvasOutlinePoint,
	CanvasOutlineUv,
	CanvasOutlineCrop,
	CanvasOutlineMatrix,
	CanvasOutlinePath,
	CanvasOutlineTarget,
	CanvasOutlineOrderTarget,
	CanvasOutlineSequenceParent,
	CanvasOutlineRenderTarget,
	CanvasOutlinePolygonProps,
	CanvasSelectableOutline,
	CanvasOutlineLayoutTarget,
	TimelineLoopDisplay,
	PointerSessionEndReason,
	KeyframeSourceFrame,
	CanvasOutlineSnapPoint,
	TimelineSequenceTimingLimits,
	TimelineTrimLimitReason,
	SelectedOutlineScaleDragState,
	SelectedOutlineRotationDragState,
	SelectedOutlineCropDragChange,
	SelectedOutlineCropDragTarget,
	SelectedOutlineCropEdge,
	SelectedOutlineCropField,
	SelectedOutlineCropFieldKey,
	SelectedOutlineCropValues,
	SelectedCropInfo,
	SelectedRotationInfo,
} from './editor-internals';
