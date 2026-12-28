// Shared with Remotion Studio through EditorInternals on the package root.
export {getSelectedOutlineActiveSchema} from './active-schema';
export {
	collectReactCommit,
	installReactCommitObserver,
} from './react-commit-adapter';
export {createTimelineCalculator} from './calculate-timeline';
export {
	getLayerKeyframeTiming,
	getKeyframeRanges,
	withKeyframeTiming,
} from './keyframe-ranges';
export type {
	CanvasOutline,
	CanvasOutlinePoint,
	CanvasOutlineUv,
	CanvasOutlineCrop,
	CanvasOutlineMatrix,
	CanvasOutlinePath,
	CanvasOutlineTarget,
} from './outline-geometry';
export {
	getCanvasOutlinePoint,
	getCanvasOutlineUv,
	scaleCanvasOutline,
} from './outline-geometry';
export {
	measureCanvasOutlineTargets,
	cropCanvasOutlinePoints,
	getTransformedSvgViewportPoints,
} from './outline-measurement';
export {orderCanvasOutlinesForRendering} from './outline-order';
export type {
	CanvasOutlineOrderTarget,
	CanvasOutlineSequenceParent,
} from './outline-order';
export type {CanvasOutlineRenderTarget} from './use-canvas-outlines';
export type {CanvasOutlinePolygonProps} from './canvas-outline-polygon';
export {
	getCanvasOutlineSelectionInteraction,
	isPointerInsideSelectedCanvasOutline,
} from './outline-interaction';
export {
	createCanvasOutlineLayoutTargetLookup,
	getCanvasOutlineActivity,
	getEditorSelectedSequenceKeys,
	getEditorSequenceKeysContainingSelection,
	getCanvasVisibleOutlineTargets,
} from './outline-targets';
export type {
	CanvasSelectableOutline,
	CanvasOutlineLayoutTarget,
} from './outline-targets';
export {getConnectedCompositions} from './get-connected-compositions';
export type {TimelineLoopDisplay} from './get-timeline-sequence-sort-key';
export {
	isCascadingSequence,
	isSeriesSequence,
	isTimelineSequenceDurationDraggable,
	isTimelineSequenceLeftEdgeDraggable,
	isTransitionSeriesSequence,
} from './sequence-actions';
export {
	EMPTY_CANVAS_SELECTION,
	getEditorSelectionAfterInteraction,
	getEditorSequenceSelectionKey,
	useEditorSelectionController,
} from './selection';
export {sortItemsByCommitOrder} from './sort-by-commit-order';
export {timelineSequenceNodePathToKey} from './timeline-sequence-node-path-to-key';
export {useEditorRuntimeValueSnapshots} from './use-runtime-value-snapshots';
export {
	isPointerSessionRelease,
	observePointerRelease,
	startCapturedPointerSession,
	startDeferredCapturedPointerSession,
} from './pointer-session';
export type {PointerSessionEndReason} from './pointer-session';
export {
	parseCssRotationToDegrees,
	parseCssRotationToEuler,
	serializeRotationFromEuler,
} from './rotation-value';
export {getLinkedScale} from './linked-scale';
export {
	getDecimalPlaces,
	getTimelineDisplayDecimalPlaces,
} from './decimal-places';
export {
	getSelectedOutlineScaleDragChanges,
	getSelectedOutlineScaleDragStates,
	getSelectedOutlineScaleDragValues,
	midpoint,
	vectorBetween,
	vectorLength,
} from './canvas-layer-scale';
export type {SelectedOutlineScaleDragState} from './canvas-layer-scale';
export {
	getAngleDegrees,
	getOutlineCenter,
	getSelectedOutline3DRotationDragValues,
	getSelectedOutlineRotationDeltaDegrees,
	getSelectedOutlineRotationDragChanges,
	getSelectedOutlineRotationDragStates,
	getSelectedOutlineRotationDragValues,
	getTransformOriginValueForRotation,
	selectedOutlineRotationSnapStepDegrees,
	snapSelectedOutlineRotationDeltaDegrees,
	startCanvasLayerRotationSurfaceDrag,
} from './canvas-layer-rotation';
export type {SelectedOutlineRotationDragState} from './canvas-layer-rotation';
export {
	canEditSelectedOutlineCrop,
	cropFieldKeys,
	getSelectedOutlineCropDragChanges,
	getSelectedOutlineCropDragTarget,
	getSelectedOutlineCropDragValues,
	getSelectedOutlineCropFollowingTransformOrigin,
	getSelectedOutlineCropValues,
	startSelectedOutlineCropDrag,
} from './canvas-layer-crop';
export type {
	SelectedOutlineCropDragChange,
	SelectedOutlineCropDragReason,
	SelectedOutlineCropDragTarget,
	SelectedOutlineCropEdge,
	SelectedOutlineCropField,
	SelectedOutlineCropFieldKey,
	SelectedOutlineCropHandle,
	SelectedOutlineCropValues,
} from './canvas-layer-crop';
export {
	getKeyframeOrEasingField,
	getSelectedCropInfo,
	getSelectedRotationInfo,
	getSelectedTransformOriginInfo,
} from './canvas-handle-mode';
export type {
	SelectedCropInfo,
	SelectedRotationInfo,
} from './canvas-handle-mode';
export {propStatusHas3DTransformValue} from './transform-3d-mode';
export {
	axisValueToUv,
	parsedTransformOriginToPercent,
	parsedTransformOriginToUv,
	parseTransformOrigin,
	parseTransformOriginZ,
	serializeTransformOrigin,
	transformOriginPercentToUv,
} from './transform-origin-value';
export {
	getKeyframeAtDisplayFrameInRanges,
	getKeyframeDisplayOffset,
	getKeyframeLocalFrame,
	getKeyframePlaybackRate,
	getKeyframeSourceFrame,
	resolveKeyframeSourceFrame,
} from './keyframe-frames';
export type {KeyframeSourceFrame} from './keyframe-frames';
export {
	canEditKeyframeEasing,
	getEasingSegmentIndex,
	getKeyframeSegments,
} from './keyframe-easing';
export {
	findCanvasOutlineSnap,
	getCanvasOutlineSnapTargets,
} from './outline-snap';
export type {CanvasOutlineSnapPoint} from './outline-snap';
export {isCanvasOutlineDragPastThreshold} from './outline-translate-drag';
export {getTimelineSequenceNaturalDuration} from './get-timeline-sequence-natural-duration';
export {
	getTimelineSequenceTimingLimits,
	getTransitionSeriesDurationLimits,
} from './get-timeline-sequence-timing-limits';
export type {TimelineSequenceTimingLimits} from './get-timeline-sequence-timing-limits';
export {getTimelineTrimLimitReason} from './timeline-trim-limit-reason';
export type {TimelineTrimLimitReason} from './timeline-trim-limit-reason';
export {
	getParentClock,
	toCompositionDelta,
	toParentDelta,
} from './timeline-drag-clock';
export {
	canUpdateTrimBefore,
	getTimelineSequenceDurationDragTargets,
	getTimelineSequenceDurationDragValue,
	getTimelineSequenceEndFieldValue,
	getTimelineSequenceLeftEdgeDragAppliedDelta,
	getTimelineSequenceLeftEdgeDragChanges,
	getTimelineSequenceLeftEdgeDragLimitReason,
	getTimelineSequenceLeftEdgeDragPreview,
	getTimelineSequenceLeftEdgeDragTargets,
	getTimelineSequenceLeftEdgeDragValuesForTarget,
} from './timeline-layer-trim';
export {
	getKeyframedSequenceDragTargets,
	isKeyframeInSequenceSource,
} from './get-keyframed-sequence-drag-targets';
export {getTimelineSelectionFromNodePathInfo} from './selection';
export {parseKeyframeFieldFromNodePath} from './parse-keyframe-field-from-node-path';
export {getSelectedEasing} from './selected-easing';
export {
	getStudioSequencePropStatus,
	isCallbackKey,
} from './sequence-keyframe-timing';
