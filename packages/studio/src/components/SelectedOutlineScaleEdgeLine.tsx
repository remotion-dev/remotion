import {
	getCanvasLayerScaleEdge,
	startCanvasLayerScaleDrag,
	type CanvasOutlineEdge,
} from '@remotion/sdk';
import React, {useContext, useMemo, useRef} from 'react';
import {Internals} from 'remotion';
import {TRANSPARENT} from '../helpers/colors';
import {startEscapeCancelableSession} from '../helpers/escape-cancelable-pointer-session';
import {createCanvasDragPreview} from './canvas-drag-preview';
import {ContextMenuForTarget} from './ContextMenu';
import {
	forceSpecificCursor,
	stopForcingSpecificCursor,
} from './ForceSpecificCursor';
import {getScaleCursor} from './selected-outline-drag';
import type {SelectedOutline} from './selected-outline-geometry';
import {saveSelectedOutlineMove} from './selected-outline-move';
import type {
	GetSelectedOutlineScale,
	SelectedOutlineContextMenuOpenHandler,
	SelectedOutlineTarget,
} from './selected-outline-types';
import {commitPendingInspectorFields} from './Timeline/focus-inspector-field';
import type {
	TimelineSelection,
	TimelineSelectionInteraction,
} from './Timeline/TimelineSelection';

export const SelectedOutlineScaleEdgeLine: React.FC<{
	readonly getAllScaleDragKeys: () => readonly string[];
	readonly getOutlineScale: GetSelectedOutlineScale;
	readonly dragging: boolean;
	readonly edge: CanvasOutlineEdge;
	readonly hitWidth: number;
	readonly outline: SelectedOutline;
	readonly onDraggingChange: (dragging: boolean) => void;
	readonly onContextMenuOpen: SelectedOutlineContextMenuOpenHandler;
	readonly onContextMenuOpenChange: (open: boolean) => void;
	readonly onHoverChange: (key: string | null) => void;
	readonly onSelect: (
		item: TimelineSelection,
		interaction: TimelineSelectionInteraction,
	) => void;
	readonly target: SelectedOutlineTarget | undefined;
}> = ({
	getAllScaleDragKeys,
	getOutlineScale,
	dragging,
	edge,
	hitWidth,
	outline,
	onDraggingChange,
	onContextMenuOpen,
	onContextMenuOpenChange,
	onHoverChange,
	onSelect,
	target,
}) => {
	const {setPropStatuses, updateDragOverrides} = useContext(
		Internals.VisualModeSettersContext,
	);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const lineRef = useRef<SVGLineElement>(null);
	const edgeInfo = useMemo(
		() => getCanvasLayerScaleEdge({points: outline.points, edge}),
		[edge, outline.points],
	);

	const onPointerDown = React.useCallback(
		(event: React.PointerEvent<SVGLineElement>) => {
			if (target === undefined || !target.canScale || edgeInfo === null) {
				return;
			}

			const preview = createCanvasDragPreview({
				updateDragOverrides,
				setPropStatuses,
				setPropStatusesBatch: null,
				getPropStatuses: (nodePath) =>
					propStatusesRef.current[
						Internals.makeSequencePropsSubscriptionKey(nodePath)
					],
			});
			let clientId: string | null = null;
			let onSessionEnd: (() => void) | null = null;
			const cancelDrag = startCanvasLayerScaleDrag({
				event,
				captureTarget: event.currentTarget,
				edge: edgeInfo,
				selected: target.selected,
				containsSelection: target.containsSelection,
				onSelect: (interaction) => onSelect(target.selection, interaction),
				getScale: (layers) => {
					if (commitPendingInspectorFields()) {
						return null;
					}

					const outlineScale = getOutlineScale(
						layers === 'selected' ? getAllScaleDragKeys() : [target.key],
					);
					if (outlineScale === null) {
						return null;
					}

					clientId = outlineScale.clientId;
					return outlineScale.scale;
				},
				optimisticValues: {
					set: ({nodePathInfo, key, value}) =>
						preview.setDragOverrides(
							nodePathInfo.sequenceSubscriptionKey,
							key,
							value,
						),
					// The preview ends in saveSelectedOutlineMove(), together for all layers.
					clear: () => undefined,
				},
				onDragStart: () => {
					onDraggingChange(true);
					forceSpecificCursor(getScaleCursor(edgeInfo.normal));
				},
				onDragEnd: ({changes, dragged}) => {
					onSessionEnd?.();
					if (dragged) {
						stopForcingSpecificCursor();
						onDraggingChange(false);
					}

					if (clientId !== null) {
						saveSelectedOutlineMove({
							changes,
							clientId,
							preview,
							actionLabel:
								changes.length > 1
									? 'Scale selected sequences'
									: 'Scale sequence',
						});
					}
				},
			});
			if (cancelDrag !== null) {
				startEscapeCancelableSession((onEnd) => {
					onSessionEnd = onEnd;
					return cancelDrag;
				});
			}
		},
		[
			edgeInfo,
			getAllScaleDragKeys,
			getOutlineScale,
			onDraggingChange,
			onSelect,
			propStatusesRef,
			setPropStatuses,
			target,
			updateDragOverrides,
		],
	);

	if (target === undefined || !target.canScale || edgeInfo === null) {
		return null;
	}

	return (
		<>
			<line
				ref={lineRef}
				x1={edgeInfo.start.x}
				y1={edgeInfo.start.y}
				x2={edgeInfo.end.x}
				y2={edgeInfo.end.y}
				stroke={TRANSPARENT}
				strokeWidth={hitWidth}
				strokeLinecap="butt"
				vectorEffect="non-scaling-stroke"
				pointerEvents="stroke"
				cursor={getScaleCursor(edgeInfo.normal)}
				data-remotion-studio-scale-edge={edge}
				data-remotion-studio-scale-edge-contains-selection={
					target.containsSelection
				}
				onPointerEnter={() => {
					if (!dragging) {
						onHoverChange(outline.key);
					}
				}}
				onPointerLeave={() => {
					if (!dragging) {
						onHoverChange(null);
					}
				}}
				onPointerDown={onPointerDown}
			/>
			<ContextMenuForTarget
				triggerRef={lineRef}
				getItems={onContextMenuOpen}
				onOpenChange={onContextMenuOpenChange}
			/>
		</>
	);
};
