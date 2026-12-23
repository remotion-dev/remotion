import {
	EditorInternals,
	type SelectedOutlineScaleDragChange,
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
import {showNotification} from './Notifications/NotificationCenter';
import {
	getSelectedOutlineScaleEdgeInfo,
	type SelectedOutlineKeyframedDragChange,
	type SelectedOutlineScaleEdge,
	type SelectedOutlineStaticDragChange,
} from './selected-outline-drag';
import type {SelectedOutline} from './selected-outline-geometry';
import {getOutlineSelectionInteraction} from './selected-outline-measurement';
import type {
	SelectedOutlineContextMenuOpenHandler,
	SelectedOutlineScaleDragTarget,
	SelectedOutlineTarget,
} from './selected-outline-types';
import {commitPendingInspectorFields} from './Timeline/focus-inspector-field';
import {getCurrentFrame} from './Timeline/imperative-state';
import {saveSequencePropsWithResult} from './Timeline/save-sequence-prop';
import type {
	TimelineSelection,
	TimelineSelectionInteraction,
} from './Timeline/TimelineSelection';

const {startSelectedOutlineScaleEdgeDrag} = EditorInternals;

export const SelectedOutlineScaleEdgeLine: React.FC<{
	readonly getAllScaleDragTargets: () => readonly SelectedOutlineScaleDragTarget[];
	readonly dragging: boolean;
	readonly edge: SelectedOutlineScaleEdge;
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
	getAllScaleDragTargets,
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
	const dragOverridesRef = useContext(
		Internals.VisualModeDragOverridesRefContext,
	);
	const {setPropStatuses, updateDragOverrides} = useContext(
		Internals.VisualModeSettersContext,
	);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const scaleDrag = target?.scaleDrag ?? null;
	const selected = target?.selected ?? false;
	const containsSelection = target?.containsSelection ?? false;
	const lineRef = useRef<SVGLineElement>(null);
	const edgeInfo = useMemo(
		() => getSelectedOutlineScaleEdgeInfo(outline.points, edge),
		[edge, outline.points],
	);

	const onPointerDown = React.useCallback(
		(event: React.PointerEvent<SVGLineElement>) => {
			if (event.button !== 0 || scaleDrag === null || edgeInfo === null) {
				return;
			}

			event.preventDefault();
			event.stopPropagation();

			const interaction = getOutlineSelectionInteraction(event);
			const shouldUpdateSelection =
				(!selected && !containsSelection) || interaction.mode !== 'replace';
			if (shouldUpdateSelection && target !== undefined) {
				onSelect(target.selection, interaction);
			}

			if (interaction.mode !== 'replace') {
				return;
			}

			if (commitPendingInspectorFields()) {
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

			const finishDrag = ({
				commit,
				dragStarted,
				changes,
			}: {
				readonly commit: boolean;
				readonly dragStarted: boolean;
				readonly changes: readonly SelectedOutlineScaleDragChange[];
			}) => {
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
					clientId: scaleDrag.clientId,
					actionLabel:
						changes.length > 1 ? 'Scale selected sequences' : 'Scale sequence',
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

			const captureTarget = event.currentTarget;
			startEscapeCancelableSession((onSessionEnd) =>
				startSelectedOutlineScaleEdgeDrag({
					event,
					captureTarget,
					edgeInfo,
					dragTargets: selected ? getAllScaleDragTargets() : [scaleDrag],
					getDragOverrides: dragOverridesRef.current.getDragOverrides,
					timelinePosition: getCurrentFrame(),
					setDragOverrides: preview.setDragOverrides,
					onDragStart: () => {
						onDraggingChange(true);
						forceSpecificCursor(edgeInfo.cursor);
					},
					onDragEnd: (end) => {
						onSessionEnd();
						finishDrag(end);
					},
				}),
			);
		},
		[
			containsSelection,
			getAllScaleDragTargets,
			edgeInfo,
			dragOverridesRef,
			onDraggingChange,
			onSelect,
			scaleDrag,
			selected,
			setPropStatuses,
			updateDragOverrides,
			propStatusesRef,
			target,
		],
	);

	if (scaleDrag === null || edgeInfo === null) {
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
				cursor={edgeInfo.cursor}
				data-remotion-studio-scale-edge={edge}
				data-remotion-studio-scale-edge-contains-selection={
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
				triggerRef={lineRef}
				getItems={onContextMenuOpen}
				onOpenChange={onContextMenuOpenChange}
			/>
		</>
	);
};
