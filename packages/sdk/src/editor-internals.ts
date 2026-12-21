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
	getStaticCallbackStatus,
} from './keyframe-ranges';
export {useIsEditorSequenceHovered} from './hover';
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
	canvasOutlinesAreEqual,
	getTransformedSvgViewportPoints,
} from './outline-measurement';
export {orderCanvasOutlinesForRendering} from './outline-order';
export type {
	CanvasOutlineOrderTarget,
	CanvasOutlineSequenceParent,
} from './outline-order';
export {useCanvasOutlineMeasurements} from './use-canvas-outline-measurements';
export {useCanvasOutlines} from './use-canvas-outlines';
export type {CanvasOutlineRenderTarget} from './use-canvas-outlines';
export {CanvasOutlinePolygon} from './canvas-outline-polygon';
export type {CanvasOutlinePolygonProps} from './canvas-outline-polygon';
export {
	getCanvasOutlineSelectionInteraction,
	isPointerInsideSelectedCanvasOutline,
} from './outline-interaction';
export {
	createCanvasOutlineLayoutTargetLookup,
	getCanvasActiveOutlineTargets,
	getCanvasOutlineActivity,
	getCanvasOutlineLayoutTargets,
	getCanvasSelectableOutlines,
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
	parseRotationToEuler,
	serializeRotationFromEuler,
} from './rotation-value';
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
export {CanvasOutlineSnapLines} from './canvas-outline-snap-lines';
export {isCanvasOutlineDragPastThreshold} from './outline-translate-drag';
export {getTimelineSequenceNaturalDuration} from './get-timeline-sequence-natural-duration';
export {
	getEffectiveSequenceTimingValues,
	getTimelineSequenceTimingLimits,
	getTransitionSeriesDurationLimits,
	getTrimPlaybackRate,
} from './get-timeline-sequence-timing-limits';
export type {TimelineSequenceTimingLimits} from './get-timeline-sequence-timing-limits';
export {
	getTimelineTrimLimitReason,
	getVisibleTimelineTrimLimitReason,
} from './timeline-trim-limit-reason';
export type {TimelineTrimLimitReason} from './timeline-trim-limit-reason';
export {
	getParentClock,
	toCompositionDelta,
	toParentDelta,
} from './timeline-drag-clock';
export {
	getKeyframedSequenceDragTargets,
	isKeyframeInSequenceSource,
} from './get-keyframed-sequence-drag-targets';
export {getTimelineSelectionFromNodePathInfo} from './selection';
export {
	getDuplicatedElementSelectionItems,
	getDuplicationKey,
	getEffectDuplicationRequest,
	getSelectedTimelineItemsDuplication,
	getSequenceDuplicationNodes,
	getSequenceDuplicationPartition,
	isDuplicatableEffectSelection,
	isDuplicatableSequenceRowSelection,
} from './duplicate-selected-timeline-item';
export {
	getDuplicatedNodePathInfos,
	getSelectedTimelineItemsDeletion,
	getSequenceDeletionNodes,
	getTimelineSelectionAfterDeletingItems,
} from './delete-selected-timeline-item';
export {
	getSequenceDropTarget,
	getSequenceReorderDragData,
} from './timeline-sequence-item-reorder';
export type {
	SequenceDropTarget,
	SequenceReorderDragData,
} from './timeline-sequence-item-reorder';
export {
	getSeriesReorderDropTarget,
	getSeriesReorderSources,
} from './series-reorder';
