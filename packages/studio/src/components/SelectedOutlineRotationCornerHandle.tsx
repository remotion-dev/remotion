import {
	getCanvasLayerRotationPivot,
	startCanvasLayerRotationDrag,
} from '@remotion/sdk';
import React, {useContext, useMemo, useRef} from 'react';
import {Internals} from 'remotion';
import {TRANSPARENT} from '../helpers/colors';
import {startEscapeCancelableSession} from '../helpers/escape-cancelable-pointer-session';
import {EditorSnappingContext} from '../state/editor-snapping';
import {createCanvasDragPreview} from './canvas-drag-preview';
import {ContextMenuForTarget} from './ContextMenu';
import {
	forceSpecificCursor,
	stopForcingSpecificCursor,
} from './ForceSpecificCursor';
import type {SelectedOutline} from './selected-outline-geometry';
import {
	getRotationCursor,
	getSelectedOutlineRotationCornerInfo,
	type SelectedOutlineRotationCorner,
} from './selected-outline-measurement';
import {
	getSelectedOutlineRotationActionLabel,
	saveSelectedOutlineMove,
} from './selected-outline-move';
import type {
	GetSelectedOutlineRotation,
	SelectedOutlineContextMenuOpenHandler,
	SelectedOutlineTarget,
} from './selected-outline-types';
import {svgPointToClientPoint} from './svg-point-to-client-point';
import {commitPendingInspectorFields} from './Timeline/focus-inspector-field';
import type {
	TimelineSelection,
	TimelineSelectionInteraction,
} from './Timeline/TimelineSelection';

export const SelectedOutlineRotationCornerHandle: React.FC<{
	readonly getAllRotationDragKeys: () => readonly string[];
	readonly getOutlineRotation: GetSelectedOutlineRotation;
	readonly corner: SelectedOutlineRotationCorner;
	readonly dragging: boolean;
	readonly handlePoint: {readonly x: number; readonly y: number};
	readonly outline: SelectedOutline;
	readonly onDraggingChange: (dragging: boolean) => void;
	readonly onContextMenuOpen: SelectedOutlineContextMenuOpenHandler;
	readonly onContextMenuOpenChange: (open: boolean) => void;
	readonly onHoverChange: (key: string | null) => void;
	readonly onSelect: (
		item: TimelineSelection,
		interaction: TimelineSelectionInteraction,
	) => void;
	readonly radius: number;
	readonly target: SelectedOutlineTarget | undefined;
}> = ({
	getAllRotationDragKeys,
	getOutlineRotation,
	corner,
	dragging,
	handlePoint,
	outline,
	onDraggingChange,
	onContextMenuOpen,
	onContextMenuOpenChange,
	onHoverChange,
	onSelect,
	radius,
	target,
}) => {
	const {setPropStatuses, updateDragOverrides} = useContext(
		Internals.VisualModeSettersContext,
	);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const {editorSnapping} = useContext(EditorSnappingContext);
	const rotationDrag = target?.rotationDrag ?? null;
	const circleRef = useRef<SVGCircleElement>(null);
	const cornerInfo = useMemo(
		() => getSelectedOutlineRotationCornerInfo(outline.points, corner),
		[corner, outline.points],
	);

	const onPointerDown = React.useCallback(
		(event: React.PointerEvent<SVGCircleElement>) => {
			const svg = event.currentTarget.ownerSVGElement;
			if (target === undefined || rotationDrag === null || svg === null) {
				return;
			}

			const pivot = svgPointToClientPoint(
				getCanvasLayerRotationPivot({
					points: outline.uncroppedPoints ?? outline.points,
					dimensions: outline.dimensions,
					transformOrigin: rotationDrag.transformOrigin,
				}),
				svg.getBoundingClientRect(),
			);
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
			const cancelDrag = startCanvasLayerRotationDrag({
				event,
				captureTarget: event.currentTarget,
				pivot,
				selected: target.selected,
				containsSelection: target.containsSelection,
				onSelect: (interaction) => onSelect(target.selection, interaction),
				getRotation: (layers) => {
					if (commitPendingInspectorFields()) {
						return null;
					}

					const outlineRotation = getOutlineRotation(
						layers === 'selected' ? getAllRotationDragKeys() : [target.key],
					);
					if (outlineRotation === null) {
						return null;
					}

					clientId = outlineRotation.clientId;
					return outlineRotation.rotation;
				},
				snapping: editorSnapping,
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
				onDragStart: () => onDraggingChange(true),
				onRotationChange: (rotationDeltaDegrees) =>
					forceSpecificCursor(
						getRotationCursor(cornerInfo.cursorDegrees + rotationDeltaDegrees),
					),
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
							actionLabel: getSelectedOutlineRotationActionLabel(
								changes.length,
							),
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
			cornerInfo,
			editorSnapping,
			getAllRotationDragKeys,
			getOutlineRotation,
			onDraggingChange,
			onSelect,
			outline.dimensions,
			outline.points,
			outline.uncroppedPoints,
			propStatusesRef,
			rotationDrag,
			setPropStatuses,
			target,
			updateDragOverrides,
		],
	);

	if (rotationDrag === null) {
		return null;
	}

	return (
		<>
			<circle
				ref={circleRef}
				cx={handlePoint.x}
				cy={handlePoint.y}
				r={radius}
				fill={TRANSPARENT}
				stroke={TRANSPARENT}
				vectorEffect="non-scaling-stroke"
				pointerEvents="all"
				cursor={cornerInfo.cursor}
				data-remotion-studio-rotation-corner={corner}
				data-remotion-studio-rotation-corner-contains-selection={
					target?.containsSelection ?? false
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
				triggerRef={circleRef}
				getItems={onContextMenuOpen}
				onOpenChange={onContextMenuOpenChange}
			/>
		</>
	);
};
