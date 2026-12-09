// Shared with Remotion Studio through EditorInternals on the package root.
export {
	collectReactCommit,
	installReactCommitObserver,
} from './react-commit-adapter';
export {createTimelineCalculator} from './calculate-timeline';
export {useIsEditorSequenceHovered} from './hover';
export type {
	EditorOutline,
	EditorOutlinePoint,
	EditorOutlineUv,
	EditorOutlineCrop,
	EditorOutlineMatrix,
	EditorOutlinePath,
	EditorOutlineTarget,
} from './outline-geometry';
export {
	getEditorOutlinePoint,
	getEditorOutlineUv,
	scaleEditorOutline,
} from './outline-geometry';
export {
	measureEditorOutlineTargets,
	cropEditorOutlinePoints,
	editorOutlinesAreEqual,
	getTransformedSvgViewportPoints,
} from './outline-measurement';
export {orderEditorOutlinesForRendering} from './outline-order';
export type {
	EditorOutlineOrderTarget,
	EditorOutlineSequenceParent,
} from './outline-order';
export {useEditorOutlineMeasurements} from './use-editor-outline-measurements';
export {useEditorOutlines} from './use-editor-outlines';
export type {EditorOutlineRenderTarget} from './use-editor-outlines';
export {EditorOutlinePolygon} from './editor-outline-polygon';
export type {EditorOutlinePolygonProps} from './editor-outline-polygon';
export {
	getEditorOutlineSelectionInteraction,
	handleEditorOutlinePointerDown,
} from './outline-interaction';
export type {EditorOutlinePointerDownDecision} from './outline-interaction';
export {
	createEditorOutlineLayoutTargetLookup,
	getEditorActiveOutlineTargets,
	getEditorOutlineActivity,
	getEditorOutlineLayoutTargets,
	getEditorSelectableOutlines,
	getEditorSelectedSequenceKeys,
	getEditorSequenceKeysContainingSelection,
	getEditorVisibleOutlineTargets,
} from './outline-targets';
export type {
	EditorSelectableOutline,
	EditorOutlineLayoutTarget,
} from './outline-targets';
export {getConnectedCompositions} from './get-connected-compositions';
export {getParentSequencePlaybackRate} from './get-sequence-visible-range';
export type {TimelineLoopDisplay} from './get-timeline-sequence-sort-key';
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
	parseTranslate,
	parseTranslateWithUnits,
	serializeTranslate,
	serializeTranslateWithUnits,
} from './translate-value';
export type {
	ParsedTranslate,
	ParsedTranslateWithUnits,
	TranslateUnit,
} from './translate-value';
export {
	getKeyframeDisplayOffset,
	getKeyframeLocalFrame,
	getKeyframePlaybackRate,
	getKeyframeSourceFrame,
	getTimelineKeyframes,
	resolveKeyframeSourceFrame,
} from './keyframe-frames';
export type {KeyframeSourceFrame} from './keyframe-frames';
export {
	getNextKeyframeDisplayFrame,
	getPreviousKeyframeDisplayFrame,
	hasKeyframeAtSourceFrame,
} from './keyframe-navigation';
export {
	getEditorKeyframeValueAtSourceFrame,
	getEditorKeyframeValueToAdd,
	isEditorKeyframablePropStatus,
	normalizeFontWeightForKeyframe,
} from './keyframe-value';
export {
	canMoveEditorKeyframes,
	getBoundedKeyframeDragDelta,
	getEditorKeyframeMove,
	getMovedEditorKeyframeOptimisticValue,
	getMovedEditorKeyframeStatus,
} from './keyframe-move';
export type {EditorKeyframeMoveTarget} from './keyframe-move';
export {getSchemaField} from './keyframes';
export {
	canEditKeyframeEasing,
	getKeyframeSegmentEasing,
	getKeyframeSegments,
} from './keyframe-easing';
export type {KeyframeSegment} from './keyframe-easing';
export {
	editorOutlineSnapThresholdPx,
	findEditorOutlineSnap,
	getEditorOutlineSnapTargets,
} from './outline-snap';
export type {
	EditorOutlineSnapAxis,
	EditorOutlineSnapEdge,
	EditorOutlineSnapGuide,
	EditorOutlineSnapPoint,
	EditorOutlineSnapResult,
	EditorOutlineSnapTarget,
	EditorOutlineSnapTargetType,
} from './outline-snap';
export {EditorOutlineSnapLines} from './editor-outline-snap-lines';
export {
	applyEditorOutlineDragAxisLock,
	applyEditorOutlineTranslateDelta,
	editorOutlineDragThresholdPx,
	editorTranslateFieldKey,
	clearEditorOutlineOptimisticValues,
	createEditorOutlineTranslateSession,
	getEditorOutlineNudgeDelta,
	getEditorOutlineNudgeDeltas,
	getEditorOutlineNudgeDirection,
	getEditorOutlineTranslateDragChanges,
	getEditorOutlineTranslateDragStates,
	getEditorOutlineTranslateDragValues,
	isEditorOutlineDragPastThreshold,
	startEditorOutlineTranslateDrag,
} from './outline-translate-drag';
export type {
	EditorOutlineDragChange,
	EditorOutlineKeyframedDragChange,
	EditorOutlineNudgeDirection,
	EditorOutlineStaticDragChange,
	EditorOutlineTranslateDragEnd,
	EditorOutlineTranslateDragSnapping,
	EditorOutlineTranslateDragState,
	EditorOutlineTranslatePropStatus,
	EditorOutlineTranslateSession,
	EditorOutlineTranslateTarget,
	SetEditorOptimisticValues,
} from './outline-translate-drag';
