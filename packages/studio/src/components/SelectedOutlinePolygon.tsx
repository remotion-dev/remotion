import {
	EditorInternals,
	getEffectAddition,
	startCanvasLayerDrag,
} from '@remotion/sdk';
import React, {useContext, useEffect, useMemo, useRef, useState} from 'react';
import {Internals} from 'remotion';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {
	BLUE,
	TIMELINE_DROP_BLUE_ALPHA_12,
	TRANSPARENT,
} from '../helpers/colors';
import {createDragAwareDoubleClickTracker} from '../helpers/drag-aware-double-click';
import {startEscapeCancelableSession} from '../helpers/escape-cancelable-pointer-session';
import {getEffectsSource} from '../helpers/get-effects-source';
import {isStudioInteractivityEnabled} from '../helpers/interactivity-enabled';
import {isMac} from '../helpers/is-mac';
import {EditorShowGuidesContext} from '../state/editor-guides';
import {EditorSnappingContext} from '../state/editor-snapping';
import {createCanvasDragPreview} from './canvas-drag-preview';
import {
	addEffectFromDrop,
	hasEffectDragType,
	isLutEffectDrop,
	LUT_EFFECT_DROP_TARGET_ATTR,
} from './effect-drag-and-drop';
import {
	forceSpecificCursor,
	stopForcingSpecificCursor,
} from './ForceSpecificCursor';
import type {SelectedOutline} from './selected-outline-geometry';
import {
	canStartSelectedOutlineMove,
	saveSelectedOutlineMove,
	type GetSelectedOutlineMove,
} from './selected-outline-move';
import type {SelectedOutlineSnapPoint} from './selected-outline-snap';
import type {
	SelectedOutlineLayoutTarget,
	SelectedOutlineTarget,
} from './selected-outline-types';
import {commitPendingInspectorFields} from './Timeline/focus-inspector-field';
import {PREVENT_CLEAR_SELECTION_ON_POINTER_DOWN_ATTR} from './Timeline/should-clear-selection-on-pointer-down';
import type {
	TimelineSelection,
	TimelineSelectionInteraction,
} from './Timeline/TimelineSelection';
import {isTimelineSelectionModifierEvent} from './Timeline/TimelineSelection';
import {useAddEffect} from './use-add-effect';

const {isPointerInsideSelectedCanvasOutline} = EditorInternals;

export const SELECTED_OUTLINE_KEY_ATTR =
	'data-remotion-studio-selected-outline-key';

const SelectedOutlinePolygonUnmemoized: React.FC<{
	readonly compositionHeight: number;
	readonly compositionWidth: number;
	readonly containsSelection: boolean;
	readonly directlySelected: boolean;
	readonly dragging: boolean;
	readonly getAllDragOutlines: () => readonly SelectedOutline[];
	readonly getLayoutTarget: () => SelectedOutlineLayoutTarget | undefined;
	readonly getOutlineMove: GetSelectedOutlineMove;
	readonly getTarget: () => SelectedOutlineTarget | undefined;
	readonly hasTarget: boolean;
	readonly hovered: boolean;
	readonly outline: SelectedOutline;
	readonly onDraggingChange: (dragging: boolean) => void;
	readonly onHoverChange: (key: string | null) => void;
	readonly onSnapPointsChange: (
		snapPoints: readonly SelectedOutlineSnapPoint[],
	) => void;
	readonly onSelect: (
		item: TimelineSelection,
		interaction: TimelineSelectionInteraction,
	) => void;
	readonly onDoubleClickTarget: (
		target: SelectedOutlineTarget,
		button: number,
		sequenceWasDragged: boolean,
	) => boolean;
	readonly scale: number;
	readonly showSelectedOutline: boolean;
	readonly translateWithCommandKey: boolean;
}> = ({
	compositionHeight,
	compositionWidth,
	containsSelection,
	directlySelected,
	dragging,
	getAllDragOutlines,
	getLayoutTarget,
	getOutlineMove,
	getTarget,
	hasTarget,
	hovered,
	outline,
	onDraggingChange,
	onHoverChange,
	onSnapPointsChange,
	onSelect,
	onDoubleClickTarget,
	scale,
	showSelectedOutline,
	translateWithCommandKey,
}) => {
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const dragAwareDoubleClick = useMemo(
		() => createDragAwareDoubleClickTracker(),
		[],
	);
	const {canvasContent} = useContext(Internals.CompositionManager);
	const {setPropStatuses, updateDragOverrides} = useContext(
		Internals.VisualModeSettersContext,
	);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const {editorSnapping} = useContext(EditorSnappingContext);
	const {editorShowGuides, guidesList} = useContext(EditorShowGuidesContext);
	const stopPointerSessionRef = useRef<(() => void) | null>(null);
	useEffect(() => {
		return () => {
			stopPointerSessionRef.current?.();
			stopPointerSessionRef.current = null;
		};
	}, []);
	const addEffect = useAddEffect();
	const [effectDropHovered, setEffectDropHovered] = useState(false);
	useEffect(() => {
		if (!effectDropHovered) {
			return;
		}

		const clearEffectDropHover = () => setEffectDropHovered(false);
		document.addEventListener('drop', clearEffectDropHover, {capture: true});
		document.addEventListener('dragend', clearEffectDropHover, {capture: true});
		return () => {
			document.removeEventListener('drop', clearEffectDropHover, {
				capture: true,
			});
			document.removeEventListener('dragend', clearEffectDropHover, {
				capture: true,
			});
		};
	}, [effectDropHovered]);
	const visible = showSelectedOutline || hovered;
	const getEffectDropTarget = React.useCallback(() => {
		if (
			previewServerState.type !== 'connected' ||
			!isStudioInteractivityEnabled()
		) {
			return null;
		}

		const target = getLayoutTarget();
		if (
			!target ||
			!getEffectAddition({
				...target,
				effectsSource: getEffectsSource(
					propStatusesRef.current,
					target.nodePathInfo.sequenceSubscriptionKey,
				),
			}).canAdd
		) {
			return null;
		}

		const nodePath = target.nodePathInfo.sequenceSubscriptionKey;
		return {
			clientId: previewServerState.clientId,
			fileName: nodePath.absolutePath,
			nodePathInfo: target.nodePathInfo,
		};
	}, [getLayoutTarget, previewServerState, propStatusesRef]);

	const onPointerDown = React.useCallback(
		(event: React.PointerEvent<SVGPolygonElement>) => {
			const target = getTarget();
			if (target === undefined) {
				return;
			}

			const pressedMove = getOutlineMove(target.key);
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
			const cancelDrag = startCanvasLayerDrag({
				event,
				captureTarget: event.currentTarget,
				scale,
				selected: target.selected,
				insideSelection:
					containsSelection ||
					isPointerInsideSelectedCanvasOutline({
						event,
						polygon: event.currentTarget,
					}),
				canMove:
					pressedMove !== null && canStartSelectedOutlineMove(pressedMove.move),
				modifierMoves:
					translateWithCommandKey &&
					(target.selected || containsSelection) &&
					(isMac ? event.metaKey : event.ctrlKey),
				onSelect: (interaction) => onSelect(target.selection, interaction),
				getMove: (layers) => {
					if (commitPendingInspectorFields()) {
						return null;
					}

					// The start positions must not contain a movement that is still running.
					stopPointerSessionRef.current?.();
					const outlineMove = getOutlineMove(
						layers === 'selected' ? null : target.key,
					);
					if (
						outlineMove === null ||
						!canStartSelectedOutlineMove(outlineMove.move)
					) {
						return null;
					}

					clientId = outlineMove.clientId;
					return outlineMove.move;
				},
				snapping: editorSnapping
					? {
							compositionHeight,
							compositionWidth,
							guides:
								editorShowGuides && canvasContent?.type === 'composition'
									? guidesList.filter(
											(guide) =>
												guide.compositionId === canvasContent.compositionId,
										)
									: [],
							getOutlines: (layers) =>
								layers === 'selected' ? getAllDragOutlines() : [outline],
							onSnapPointsChange,
						}
					: null,
				optimisticValues: {
					set: ({nodePathInfo, key, value}) =>
						preview.setDragOverrides(
							nodePathInfo.sequenceSubscriptionKey,
							key,
							value,
						),
					clear: preview.cancel,
				},
				onDragStart: () => {
					onDraggingChange(true);
					forceSpecificCursor('default');
				},
				onDragEnd: ({changes, dragged}) => {
					onSessionEnd?.();
					stopPointerSessionRef.current = null;
					dragAwareDoubleClick.endPointerGesture(dragged);
					if (dragged) {
						stopForcingSpecificCursor();
						onDraggingChange(false);
					}

					if (clientId !== null) {
						saveSelectedOutlineMove({
							changes,
							clientId,
							preview,
							actionLabel: null,
						});
					}
				},
			});
			if (cancelDrag !== null) {
				// An undo cancels the drag as well.
				stopPointerSessionRef.current = startEscapeCancelableSession(
					(onEnd) => {
						onSessionEnd = onEnd;
						return cancelDrag;
					},
				);
			}
		},
		[
			canvasContent,
			compositionHeight,
			compositionWidth,
			containsSelection,
			dragAwareDoubleClick,
			editorShowGuides,
			editorSnapping,
			getAllDragOutlines,
			getOutlineMove,
			getTarget,
			guidesList,
			onDraggingChange,
			onSelect,
			onSnapPointsChange,
			outline,
			scale,
			setPropStatuses,
			updateDragOverrides,
			propStatusesRef,
			translateWithCommandKey,
		],
	);

	const performDoubleClick = React.useCallback(
		(event: React.MouseEvent<SVGPolygonElement>) => {
			if (isTimelineSelectionModifierEvent(event)) {
				return;
			}

			const target = getTarget();
			if (target === undefined) {
				return;
			}

			if (
				!onDoubleClickTarget(
					target,
					event.button,
					dragAwareDoubleClick.consumePointerGestureWasDragged(),
				)
			) {
				return;
			}

			event.preventDefault();
			event.stopPropagation();
		},
		[dragAwareDoubleClick, getTarget, onDoubleClickTarget],
	);
	const onClick = React.useCallback(
		(event: React.MouseEvent<SVGPolygonElement>) => {
			if (!dragAwareDoubleClick.acceptClickAsDoubleClick(event)) {
				return;
			}

			performDoubleClick(event);
		},
		[dragAwareDoubleClick, performDoubleClick],
	);

	const onEffectDragOver = React.useCallback(
		(event: React.DragEvent<SVGPolygonElement>) => {
			if (!hasEffectDragType(event.dataTransfer)) {
				return;
			}

			const effectDrop = getEffectDropTarget();
			if (effectDrop === null) {
				return;
			}

			event.preventDefault();
			event.stopPropagation();
			event.dataTransfer.dropEffect = 'copy';
			setEffectDropHovered(true);
		},
		[getEffectDropTarget],
	);

	const onEffectDragLeave = React.useCallback(
		(event: React.DragEvent<SVGPolygonElement>) => {
			if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
				return;
			}

			setEffectDropHovered(false);
		},
		[],
	);

	const onEffectDrop = React.useCallback(
		async (event: React.DragEvent<SVGPolygonElement>) => {
			if (
				!hasEffectDragType(event.dataTransfer) &&
				!isLutEffectDrop(event.nativeEvent)
			) {
				return;
			}

			const effectDrop = getEffectDropTarget();
			if (effectDrop === null) {
				return;
			}

			event.preventDefault();
			event.stopPropagation();
			setEffectDropHovered(false);

			await addEffectFromDrop({
				dataTransfer: event.dataTransfer,
				nodePathInfo: effectDrop.nodePathInfo,
				addEffect,
			});
		},
		[addEffect, getEffectDropTarget],
	);

	const points = useMemo(
		() => outline.points.map((point) => `${point.x},${point.y}`).join(' '),
		[outline.points],
	);
	const matrixTransform = useMemo(
		() =>
			outline.path === null
				? null
				: `matrix(${outline.path.matrix.a} ${outline.path.matrix.b} ${outline.path.matrix.c} ${outline.path.matrix.d} ${outline.path.matrix.e} ${outline.path.matrix.f})`,
		[outline.path],
	);
	const onPointerEnter = React.useCallback(() => {
		if (!dragging) {
			onHoverChange(outline.key);
		}
	}, [dragging, onHoverChange, outline.key]);
	const onPointerLeave = React.useCallback(() => {
		if (!dragging) {
			onHoverChange(null);
		}
	}, [dragging, onHoverChange]);
	const strokeOpacity = visible || effectDropHovered ? 1 : 0;

	return (
		<g>
			<polygon
				{...{
					[PREVENT_CLEAR_SELECTION_ON_POINTER_DOWN_ATTR]: 'true',
					[SELECTED_OUTLINE_KEY_ATTR]: outline.key,
					[LUT_EFFECT_DROP_TARGET_ATTR]:
						getEffectDropTarget() !== null ? 'true' : undefined,
				}}
				onPointerDown={onPointerDown}
				onPointerDownCapture={dragAwareDoubleClick.beginPointerGesture}
				onClick={onClick}
				onDragOver={onEffectDragOver}
				onDragLeave={onEffectDragLeave}
				onDrop={onEffectDrop}
				data-remotion-canvas-outline-key={outline.key}
				data-remotion-directly-selected-outline={
					directlySelected ? 'true' : undefined
				}
				points={points}
				fill={effectDropHovered ? TIMELINE_DROP_BLUE_ALPHA_12 : TRANSPARENT}
				stroke={matrixTransform === null ? BLUE : 'transparent'}
				strokeOpacity={strokeOpacity}
				strokeWidth={2}
				vectorEffect="non-scaling-stroke"
				pointerEvents={hasTarget ? 'all' : 'none'}
				onPointerEnter={onPointerEnter}
				onPointerLeave={onPointerLeave}
			/>
			{matrixTransform === null ? null : (
				<path
					d={outline.path?.d ?? ''}
					transform={matrixTransform}
					fill="none"
					stroke={BLUE}
					strokeOpacity={strokeOpacity}
					strokeWidth={2}
					vectorEffect="non-scaling-stroke"
					pointerEvents="none"
				/>
			)}
		</g>
	);
};

export const SelectedOutlinePolygon = React.memo(
	SelectedOutlinePolygonUnmemoized,
);
