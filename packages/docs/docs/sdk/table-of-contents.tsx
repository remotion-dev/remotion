import React from 'react';
import {Grid} from '../../components/TableOfContents/Grid';
import {TOCItem} from '../../components/TableOfContents/TOCItem';

export const TableOfContents: React.FC = () => {
	return (
		<div>
			<Grid>
				<TOCItem link="/docs/sdk/canvas">
					<strong>{'<Canvas>'}</strong>
					<div>Preview a composition with selectable, movable outlines</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/create-editor-controller">
					<strong>createEditorController()</strong>
					<div>Connect the canvas, timeline, selection, and hover</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/use-editor-controller">
					<strong>useEditorController()</strong>
					<div>Create a stable controller in a React component</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/connect-editor-controller">
					<strong>connectEditorController()</strong>
					<div>Sync the controller with a preview in another document</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/create-editor-selection-controller">
					<strong>createEditorSelectionController()</strong>
					<div>Create a standalone selection store</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/create-editor-hover-controller">
					<strong>createEditorHoverController()</strong>
					<div>Create a standalone hover store</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/use-editor-selection">
					<strong>useEditorSelection()</strong>
					<div>Subscribe to selected layers and other items</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/use-editor-sequence-hover">
					<strong>useEditorSequenceHover()</strong>
					<div>Synchronize hover between a layer list and the canvas</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/use-editor-hover">
					<strong>useEditorHover()</strong>
					<div>Subscribe to the current hovered sequence</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-sequence-node-path-info">
					<strong>getEditorSequenceNodePathInfo()</strong>
					<div>Resolve a timeline track's selection identity</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-sequence-source-location">
					<strong>getEditorSequenceSourceLocation()</strong>
					<div>Find where a timeline track's JSX element was written</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-selection-item-key">
					<strong>getEditorSelectionItemKey()</strong>
					<div>Compare selection items by identity</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/find-editor-layers">
					<strong>findEditorLayers()</strong>
					<div>Find the layers of selected items</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/remap-editor-selection">
					<strong>remapEditorSelection()</strong>
					<div>Keep a selection on its layers after source edits</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-sequence-actions">
					<strong>getEditorSequenceActions()</strong>
					<div>Find out which actions a layer allows</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-sequence-split">
					<strong>getEditorSequenceSplit()</strong>
					<div>Check if and where a layer can be split at a frame</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-layer-move">
					<strong>getTimelineLayerMove()</strong>
					<div>Move layers and their keyframes to another time</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-layer-trim">
					<strong>getTimelineLayerTrim()</strong>
					<div>Trim the end of layers in the timeline</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-canvas-layer-move">
					<strong>getCanvasLayerMove()</strong>
					<div>Check which layers can be moved on the canvas</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-canvas-layer-move-changes">
					<strong>getCanvasLayerMoveChanges()</strong>
					<div>Move layers on the canvas by a distance</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-canvas-nudge-delta">
					<strong>getCanvasNudgeDelta()</strong>
					<div>Get the distance that an arrow key moves layers</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/start-canvas-layer-drag">
					<strong>startCanvasLayerDrag()</strong>
					<div>Select and drag layers with your own outlines</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-canvas-layer-scale">
					<strong>getCanvasLayerScale()</strong>
					<div>Check which layers can be scaled on the canvas</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-canvas-layer-scale-edge">
					<strong>getCanvasLayerScaleEdge()</strong>
					<div>Get where an edge of an outline is and how it scales</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/start-canvas-layer-scale-drag">
					<strong>startCanvasLayerScaleDrag()</strong>
					<div>Scale layers by dragging an edge of their outline</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-canvas-layer-rotation">
					<strong>getCanvasLayerRotation()</strong>
					<div>Check which layers can be rotated on the canvas</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-canvas-layer-rotation-pivot">
					<strong>getCanvasLayerRotationPivot()</strong>
					<div>Get the point that a layer turns around</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/start-canvas-layer-rotation-drag">
					<strong>startCanvasLayerRotationDrag()</strong>
					<div>Rotate layers by dragging a corner of their outline</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-canvas-layer-crop">
					<strong>getCanvasLayerCrop()</strong>
					<div>
						Read the crop of a layer and check whether it can be cropped
					</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/start-canvas-layer-crop-drag">
					<strong>startCanvasLayerCropDrag()</strong>
					<div>Crop a layer by dragging a handle of its outline</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-canvas-selection-handle-mode">
					<strong>getCanvasSelectionHandleMode()</strong>
					<div>
						Check whether the selection shows crop, rotation or transform origin
						handles
					</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/use-canvas-outlines">
					<strong>useCanvasOutlines()</strong>
					<div>Measure the outlines of the selected and hovered layers</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-canvas-selectable-outlines">
					<strong>getCanvasSelectableOutlines()</strong>
					<div>Get the layers that can get an outline</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-dropped-media-url">
					<strong>getDroppedMediaUrl()</strong>
					<div>Get the address of media that is dropped</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-asset-type">
					<strong>getAssetType()</strong>
					<div>Recognize images, videos and audio</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-layer-addition">
					<strong>getLayerAddition()</strong>
					<div>Get where and when a new layer is added</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-layer-duplication">
					<strong>getTimelineLayerDuplication()</strong>
					<div>Duplicate the selected layers</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-duplicated-selection">
					<strong>getTimelineDuplicatedSelection()</strong>
					<div>Select the copies after duplicating</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-deletion">
					<strong>getTimelineDeletion()</strong>
					<div>Find what the Delete key deletes</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-selection-after-deletion">
					<strong>getTimelineSelectionAfterDeletion()</strong>
					<div>Set the selection after deleting</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-copy">
					<strong>getTimelineCopy()</strong>
					<div>Copy the selected effects or prop</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-cut">
					<strong>getTimelineCut()</strong>
					<div>Cut the selected effects</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-paste">
					<strong>getTimelinePaste()</strong>
					<div>Find what pasting changes</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-layer-reorder-sources">
					<strong>getTimelineLayerReorderSources()</strong>
					<div>Start dragging layer rows</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-layer-reorder-target">
					<strong>getTimelineLayerReorderTarget()</strong>
					<div>Check where dragged layer rows can be dropped</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-layer-sibling-indexes">
					<strong>getTimelineLayerSiblingIndexes()</strong>
					<div>Number the layer rows of each parent</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-series-reorder-sources">
					<strong>getTimelineSeriesReorderSources()</strong>
					<div>Start dragging clips of a series</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-series-reorder-target">
					<strong>getTimelineSeriesReorderTarget()</strong>
					<div>Check where dragged clips of a series can be dropped</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-sequence-reorder-insertion-index">
					<strong>getEditorSequenceReorderInsertionIndex()</strong>
					<div>Locate a group drop in the sibling list</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-sequence-timing-limits">
					<strong>getEditorSequenceTimingLimits()</strong>
					<div>Get how far a layer can be trimmed</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-markers">
					<strong>getEditorMarkers()</strong>
					<div>List the markers of the mounted composition</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-prop-statuses">
					<strong>getEditorPropStatuses()</strong>
					<div>Evaluate the prop statuses read from the source</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-prop-edit">
					<strong>getEditorPropEdit()</strong>
					<div>Get the source change of a new prop value</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-prop-reset">
					<strong>getEditorPropReset()</strong>
					<div>Check if and how a prop resets to its default</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-keyframes">
					<strong>getEditorKeyframes()</strong>
					<div>Place the keyframes of a prop on the timeline</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-keyframe-toggle">
					<strong>getEditorKeyframeToggle()</strong>
					<div>Add, remove and navigate keyframes at a frame</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-keyframe-value-change">
					<strong>getEditorKeyframeValueChange()</strong>
					<div>Replace the value of a selected keyframe</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/start-timeline-keyframe-drag">
					<strong>startTimelineKeyframeDrag()</strong>
					<div>Select and drag keyframes of a timeline</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-keyframe-deletions">
					<strong>getTimelineKeyframeDeletions()</strong>
					<div>Delete the selected keyframes</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-effect-catalog">
					<strong>getEffectCatalog()</strong>
					<div>List the effects that can be added</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-effect-addition">
					<strong>getEffectAddition()</strong>
					<div>Check whether a layer can get an effect</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-effect-deletion">
					<strong>getTimelineEffectDeletion()</strong>
					<div>Delete the selected effects</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-effect-duplication">
					<strong>getTimelineEffectDuplication()</strong>
					<div>Duplicate the selected effects</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-effect-reorder-selection">
					<strong>getTimelineEffectReorderSelection()</strong>
					<div>Find the effects that move together</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-keyframe-easing-segments">
					<strong>getEditorKeyframeEasingSegments()</strong>
					<div>Describe the segments between keyframes on the timeline</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-keyframe-easing-change">
					<strong>getEditorKeyframeEasingChange()</strong>
					<div>Set the easing between two keyframes</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-keyframe-easing">
					<strong>getTimelineKeyframeEasing()</strong>
					<div>Read the easing of a selected segment</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-keyframe-easing-fields">
					<strong>getTimelineKeyframeEasingFields()</strong>
					<div>Split an easing into the values of an editor</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/timeline-keyframe-easing-limits">
					<strong>timelineKeyframeEasingLimits</strong>
					<div>The ranges of the bezier and spring fields</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-keyframe-easing-to-write">
					<strong>getTimelineKeyframeEasingToWrite()</strong>
					<div>Prepare an edited easing for the source</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/are-timeline-keyframe-easings-equal">
					<strong>areTimelineKeyframeEasingsEqual()</strong>
					<div>Compare two easings</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-timeline-keyframe-easing-function">
					<strong>getTimelineKeyframeEasingFunction()</strong>
					<div>Get the function of an easing to draw its curve</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-keyframe-settings">
					<strong>getEditorKeyframeSettings()</strong>
					<div>Read the extrapolation, output and posterize options</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-keyframe-settings-change">
					<strong>getEditorKeyframeSettingsChange()</strong>
					<div>Write the interpolation options of a keyframed prop</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-keyframe-change-optimistic-value">
					<strong>getEditorKeyframeChangeOptimisticValue()</strong>
					<div>Show a keyframe change before the source is updated</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-prop-value-at-frame">
					<strong>getEditorPropValueAtFrame()</strong>
					<div>Read the value of a prop at a frame from the source</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/get-editor-keyframe-source-frame">
					<strong>getEditorKeyframeSourceFrame()</strong>
					<div>Convert a composition frame to the interpolation clock</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/parse-editor-translate">
					<strong>parseEditorTranslate()</strong>
					<div>Read pixel coordinates from a translate value</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/serialize-editor-translate">
					<strong>serializeEditorTranslate()</strong>
					<div>Write pixel coordinates as a translate value</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/parse-editor-translate-with-units">
					<strong>parseEditorTranslateWithUnits()</strong>
					<div>Read a translate value and keep its units</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/serialize-editor-translate-with-units">
					<strong>serializeEditorTranslateWithUnits()</strong>
					<div>Write a translate value with units</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/parse-editor-rotation">
					<strong>parseEditorRotation()</strong>
					<div>Read the axis and angle of a rotate value</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/serialize-editor-rotation">
					<strong>serializeEditorRotation()</strong>
					<div>Write an angle as a rotate value</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/parse-editor-scale">
					<strong>parseEditorScale()</strong>
					<div>Read the factors of a scale value</div>
				</TOCItem>
				<TOCItem link="/docs/sdk/serialize-editor-scale">
					<strong>serializeEditorScale()</strong>
					<div>Write factors as a scale value</div>
				</TOCItem>
			</Grid>
		</div>
	);
};
