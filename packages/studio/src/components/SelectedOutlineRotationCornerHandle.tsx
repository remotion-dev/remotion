import {EditorInternals} from '@remotion/sdk';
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
import {showNotification} from './Notifications/NotificationCenter';
import type {
	SelectedOutlineKeyframedDragChange,
	SelectedOutlineStaticDragChange,
} from './selected-outline-drag';
import type {SelectedOutline} from './selected-outline-geometry';
import {
	getOutlineSelectionInteraction,
	getRotationCursor,
	getSelectedOutlineRotationCornerInfo,
	getSelectedOutlineRotationPivot,
	type SelectedOutlineRotationCorner,
} from './selected-outline-measurement';
import {getSelectedOutlineRotationActionLabel} from './selected-outline-move';
import type {
	SelectedOutlineContextMenuOpenHandler,
	SelectedOutlineRotationDragTarget,
	SelectedOutlineTarget,
} from './selected-outline-types';
import {svgPointToClientPoint} from './svg-point-to-client-point';
import {commitPendingInspectorFields} from './Timeline/focus-inspector-field';
import {getCurrentFrame} from './Timeline/imperative-state';
import {saveSequencePropsWithResult} from './Timeline/save-sequence-prop';
import type {
	TimelineSelection,
	TimelineSelectionInteraction,
} from './Timeline/TimelineSelection';

const {startSelectedOutlineRotationCornerDrag} = EditorInternals;

export const SelectedOutlineRotationCornerHandle: React.FC<{
	readonly getAllRotationDragTargets: () => readonly SelectedOutlineRotationDragTarget[];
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
	getAllRotationDragTargets,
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
	const dragOverridesRef = useContext(
		Internals.VisualModeDragOverridesRefContext,
	);
	const {setPropStatuses, updateDragOverrides} = useContext(
		Internals.VisualModeSettersContext,
	);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const {editorSnapping} = useContext(EditorSnappingContext);
	const rotationDrag = target?.rotationDrag ?? null;
	const selected = target?.selected ?? false;
	const containsSelection = target?.containsSelection ?? false;
	const circleRef = useRef<SVGCircleElement>(null);
	const cornerInfo = useMemo(
		() => getSelectedOutlineRotationCornerInfo(outline.points, corner),
		[corner, outline.points],
	);

	const onPointerDown = React.useCallback(
		(event: React.PointerEvent<SVGCircleElement>) => {
			if (event.button !== 0 || rotationDrag === null) {
				return;
			}

			event.preventDefault();
			event.stopPropagation();

			const svg = event.currentTarget.ownerSVGElement;
			if (svg === null) {
				return;
			}

			const interaction = getOutlineSelectionInteraction(event);
			const shouldUpdateSelection =
				(!selected && !containsSelection) || interaction.mode === 'toggle';
			if (shouldUpdateSelection && target !== undefined) {
				onSelect(
					target.selection,
					interaction.mode === 'toggle' ? interaction : {mode: 'replace'},
				);
			}

			if (interaction.mode === 'toggle') {
				return;
			}

			if (commitPendingInspectorFields()) {
				return;
			}

			const svgRect = svg.getBoundingClientRect();
			const center = svgPointToClientPoint(
				getSelectedOutlineRotationPivot({
					dimensions: outline.dimensions,
					points: outline.uncroppedPoints ?? outline.points,
					transformOriginValue: rotationDrag.transformOriginValue,
				}),
				svgRect,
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
			let onSessionEnd: (() => void) | null = null;

			const finishDrag = ({
				commit,
				dragStarted,
				changes,
			}: {
				readonly commit: boolean;
				readonly dragStarted: boolean;
				readonly changes: (
					| SelectedOutlineStaticDragChange
					| SelectedOutlineKeyframedDragChange
				)[];
			}) => {
				onSessionEnd?.();
				if (dragStarted) {
					stopForcingSpecificCursor();
					onDraggingChange(false);
				}

				if (!commit || changes.length === 0) {
					preview.cancel();
					return;
				}

				const changesToSave: (
					| SelectedOutlineStaticDragChange
					| SelectedOutlineKeyframedDragChange
				)[] = [];
				for (const change of changes) {
					const nodePath = preview.getNodePath(change.nodePath);
					if (nodePath === null) {
						preview.cancel();
						return;
					}

					changesToSave.push({...change, nodePath});
				}

				const staticChanges = changesToSave.filter(
					(change): change is SelectedOutlineStaticDragChange =>
						change.type === 'static',
				);
				const keyframedChanges = changesToSave.filter(
					(change): change is SelectedOutlineKeyframedDragChange =>
						change.type === 'keyframed',
				);

				saveSequencePropsWithResult({
					changes: staticChanges,
					effectChanges: null,
					addedKeyframes: keyframedChanges,
					movedKeyframes: null,
					setPropStatuses: preview.setPropStatuses,
					clientId: rotationDrag.clientId,
					actionLabel: getSelectedOutlineRotationActionLabel(changes.length),
				})
					.then((response) => {
						if (response && !response.canUpdate) {
							throw new Error(
								'The layer could not be updated. Try the edit again.',
							);
						}

						preview.acknowledge(response);
					})
					.catch((err) => {
						preview.fail();
						showNotification(
							`Could not save sequence props: ${
								err instanceof Error ? err.message : String(err)
							}`,
							4000,
						);
					});
			};

			const cancelDrag = startSelectedOutlineRotationCornerDrag({
				event,
				captureTarget: event.currentTarget,
				center,
				dragTargets: selected ? getAllRotationDragTargets() : [rotationDrag],
				getDragOverrides: dragOverridesRef.current.getDragOverrides,
				timelinePosition: getCurrentFrame(),
				snapping: editorSnapping,
				setDragOverrides: preview.setDragOverrides,
				onDragStart: () => onDraggingChange(true),
				onRotationChange: (rotationDeltaDegrees) =>
					forceSpecificCursor(
						getRotationCursor(cornerInfo.cursorDegrees + rotationDeltaDegrees),
					),
				onDragEnd: finishDrag,
			});
			startEscapeCancelableSession((onEnd) => {
				onSessionEnd = onEnd;
				return cancelDrag;
			});
		},
		[
			containsSelection,
			cornerInfo,
			editorSnapping,
			dragOverridesRef,
			getAllRotationDragTargets,
			onDraggingChange,
			outline.dimensions,
			outline.points,
			outline.uncroppedPoints,
			onSelect,
			rotationDrag,
			selected,
			setPropStatuses,
			updateDragOverrides,
			propStatusesRef,
			target,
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
					containsSelection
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
