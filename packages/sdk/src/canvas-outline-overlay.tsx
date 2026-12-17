import {PlayerInternals} from '@remotion/player';
import type {RefObject} from 'react';
import React, {
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import {Internals, type TSequence} from 'remotion';
import {startEditorCanvasLayerDrag} from './canvas-layer-drag';
import {
	getEditorCanvasLayerMove,
	getEditorCanvasLayerMoveChanges,
	getEditorCanvasNudgeDelta,
	type EditorCanvasLayerMove,
} from './canvas-layer-move';
import {CanvasOutlinePolygon} from './canvas-outline-polygon';
import {CanvasOutlineSnapLines} from './canvas-outline-snap-lines';
import type {
	EditorController,
	EditorOptimisticValuesController,
} from './editor-controller';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import {useEditorHover, useEditorSequenceHover} from './hover';
import type {EditorOptimisticValue} from './optimistic-value';
import type {CanvasOutline} from './outline-geometry';
import {scaleCanvasOutline} from './outline-geometry';
import {isPointerInsideSelectedCanvasOutline} from './outline-interaction';
import type {CanvasOutlineSnapPoint} from './outline-snap';
import {
	getCanvasActiveOutlineTargets,
	getCanvasOutlineActivity,
	getCanvasOutlineLayoutTargets,
	getCanvasSelectableOutlines,
	getEditorSelectedSequenceKeys,
	getEditorSequenceKeysContainingSelection,
	getCanvasVisibleOutlineTargets,
	type CanvasOutlineLayoutTarget,
	type CanvasSelectableOutline,
} from './outline-targets';
import {
	getEditorSequenceSelectionKey,
	useEditorSelection,
	type EditorSelectionItem,
} from './selection';
import type {EditorSequenceNodePathResolver} from './sequence-node-path';
import type {
	EditorSequencePropChange,
	EditorSequencePropsChangeHandler,
	EditorSequencePropStatusResolver,
} from './sequence-props-change';
import {timelineSequenceNodePathToKey} from './timeline-sequence-node-path-to-key';
import {useCanvasOutlines} from './use-canvas-outlines';
import {useEditorRuntimeValueSnapshots} from './use-runtime-value-snapshots';
import {useSyncExternalStore} from './use-sync-external-store';

const OUTLINE_COLOR = '#0b84f3';
const SNAP_COLOR = '#ff00ff';

const overlayStyle: React.CSSProperties = {
	position: 'absolute',
	inset: 0,
	overflow: 'hidden',
	touchAction: 'none',
	outline: 'none',
};

type MeasuredOutlines = {
	readonly targets: readonly CanvasOutlineLayoutTarget[];
	readonly outlinesByKey: ReadonlyMap<string, CanvasOutline>;
};

// As in the Remotion Studio, a position that is not in pixels does not move, but
// it does not stop the other selected layers, and it counts for their bounding box.
const canStartMove = ({reasons}: EditorCanvasLayerMove) =>
	reasons.some((reason) => reason === null || reason === 'not-in-pixels');

// The optimistic values of one drag. Clearing them brings back the value of an
// earlier move that is not in the source yet, unless it was cleared meanwhile.
const createDragOptimisticValues = (
	updateDragOverrides: React.ContextType<
		typeof Internals.VisualModeSettersContext
	>['updateDragOverrides'],
): EditorOptimisticValuesController => {
	const ownValues = new Set<EditorOptimisticValue>();
	const earlierValues = new Map<string, EditorOptimisticValue>();
	const getFieldKey = (nodePathInfo: SequenceNodePathInfo, key: string) =>
		`${Internals.makeSequencePropsSubscriptionKey(nodePathInfo.sequenceSubscriptionKey)}\0${key}`;

	return {
		set: ({nodePathInfo, key, value}) => {
			const fieldKey = getFieldKey(nodePathInfo, key);
			ownValues.add(value);
			updateDragOverrides(nodePathInfo.sequenceSubscriptionKey, (current) => {
				const shown = current[key];
				if (shown === undefined) {
					earlierValues.delete(fieldKey);
				} else if (!ownValues.has(shown)) {
					earlierValues.set(fieldKey, shown);
				}

				return {...current, [key]: value};
			});
		},
		clear: (nodePathInfo) => {
			updateDragOverrides(nodePathInfo.sequenceSubscriptionKey, (current) =>
				Object.fromEntries(
					Object.entries(current).flatMap(([key, value]) => {
						if (!ownValues.has(value)) {
							return [[key, value]];
						}

						const earlier = earlierValues.get(getFieldKey(nodePathInfo, key));
						return earlier === undefined ? [] : [[key, earlier]];
					}),
				),
			);
		},
	};
};

// Shared by every outline of the overlay; stable so outlines only re-render
// for their own geometry and state.
type OverlayEditing = {
	readonly enabled: boolean;
	readonly getScale: () => number;
	readonly getMove: (
		selectableOutlines: readonly CanvasSelectableOutline[],
	) => EditorCanvasLayerMove;
	/** The selected sources, including instances outside the current frame. */
	readonly getSelectedMove: () => EditorCanvasLayerMove;
	readonly getMovedOutlines: () => readonly CanvasOutline[];
	readonly getCompositionSize: () => {
		readonly compositionWidth: number;
		readonly compositionHeight: number;
	};
	readonly onDraggingChange: (dragging: boolean) => void;
	readonly onSnapPointsChange: (
		snapPoints: readonly CanvasOutlineSnapPoint[],
	) => void;
	readonly commitChanges: (
		changes: readonly EditorSequencePropChange[],
		layers: readonly Pick<EditorSequencePropChange, 'nodePathInfo'>[],
	) => void;
};

const CanvasOutlineElement = React.memo(
	({
		controller,
		containerRef,
		outline,
		target,
		selectableItems,
		dragging,
		editing,
	}: {
		readonly controller: EditorController;
		readonly containerRef: RefObject<SVGSVGElement | null>;
		readonly outline: CanvasOutline;
		readonly target: CanvasOutlineLayoutTarget;
		readonly selectableItems: readonly EditorSelectionItem[];
		readonly dragging: boolean;
		readonly editing: OverlayEditing;
	}) => {
		const {hovered, onPointerEnter, onPointerLeave} = useEditorSequenceHover({
			controller: controller.hover,
			nodePathInfo: target.nodePathInfo,
			source: 'canvas',
		});
		const onHoverChange = useCallback(
			(key: string | null) => {
				if (key === null) {
					onPointerLeave();
				} else {
					onPointerEnter();
				}
			},
			[onPointerEnter, onPointerLeave],
		);
		const {updateDragOverrides} = useContext(
			Internals.VisualModeSettersContext,
		);
		const cancelDragRef = useRef<(() => void) | null>(null);
		useEffect(() => {
			return () => cancelDragRef.current?.();
		}, []);
		const onPointerDown = useCallback(
			(event: React.PointerEvent<SVGPolygonElement>) => {
				if (event.button !== 0) {
					return;
				}

				containerRef.current?.focus({preventScroll: true});
				let move: EditorCanvasLayerMove | null = null;
				const cancelDrag = startEditorCanvasLayerDrag({
					event,
					captureTarget: event.currentTarget,
					scale: editing.getScale(),
					selected: target.selected,
					insideSelection:
						target.containsSelection ||
						isPointerInsideSelectedCanvasOutline({
							event,
							polygon: event.currentTarget,
						}),
					canMove: editing.enabled && canStartMove(editing.getMove([target])),
					modifierMoves: false,
					onSelect: ({mode}) =>
						controller.selection.select({
							item: target.selection,
							mode,
							allSelectableItems: selectableItems,
						}),
					getMove: (layers) => {
						if (!editing.enabled) {
							return null;
						}

						cancelDragRef.current?.();
						move =
							layers === 'selected'
								? editing.getSelectedMove()
								: editing.getMove([target]);
						return move.layers.length === 0 ? null : move;
					},
					snapping: {
						...editing.getCompositionSize(),
						guides: [],
						getOutlines: (layers) =>
							layers === 'selected' ? editing.getMovedOutlines() : [outline],
						onSnapPointsChange: editing.onSnapPointsChange,
					},
					optimisticValues: createDragOptimisticValues(updateDragOverrides),
					onDragStart: () => {
						editing.onDraggingChange(true);
						controller.hover.clear('canvas');
					},
					onDragEnd: ({changes, dragged}) => {
						cancelDragRef.current = null;
						if (dragged) {
							editing.onDraggingChange(false);
						}

						if (changes.length > 0 && move !== null) {
							editing.commitChanges(changes, move.layers);
						}
					},
				});
				if (cancelDrag !== null) {
					cancelDragRef.current = cancelDrag;
				}
			},
			[
				containerRef,
				controller.hover,
				controller.selection,
				editing,
				outline,
				selectableItems,
				target,
				updateDragOverrides,
			],
		);
		return (
			<CanvasOutlinePolygon
				outline={outline}
				directlySelected={target.selected}
				data-selected={target.selected}
				dragging={dragging}
				visible={target.showSelectedOutline || hovered}
				interactive
				stroke={OUTLINE_COLOR}
				fill="transparent"
				onHoverChange={onHoverChange}
				onPointerDown={onPointerDown}
			/>
		);
	},
);

// Only this leaf subscribes to the frame. An idle, unselected editor does not
// measure its composition or render its layer list on every playback frame.
const ActiveCanvasOutlines = React.memo(
	({
		controller,
		containerRef,
		contentRoot,
		scale,
		selectableOutlines,
		sequences,
		selectableItems,
		measureAll,
		dragging,
		editing,
		measuredRef,
	}: {
		readonly controller: EditorController;
		readonly containerRef: RefObject<SVGSVGElement | null>;
		readonly contentRoot: HTMLElement;
		readonly scale: number;
		readonly selectableOutlines: readonly CanvasSelectableOutline[];
		readonly sequences: readonly TSequence[];
		readonly selectableItems: readonly EditorSelectionItem[];
		readonly measureAll: boolean;
		readonly dragging: boolean;
		readonly editing: OverlayEditing;
		readonly measuredRef: React.MutableRefObject<MeasuredOutlines>;
	}) => {
		const frame = Internals.Timeline.useTimelinePosition();
		const {selectedItems} = useEditorSelection(controller.selection);
		const hover = useEditorHover(controller.hover);
		const {getDragOverrides} = useContext(
			Internals.VisualModeDragOverridesContext,
		);
		const selectedSequenceKeys = useMemo(
			() => getEditorSelectedSequenceKeys(selectedItems),
			[selectedItems],
		);
		const sequenceKeysContainingSelection = useMemo(
			() => getEditorSequenceKeysContainingSelection(selectedItems),
			[selectedItems],
		);
		const hoveredTimelineNodePathKey =
			hover?.source === 'timeline' ? hover.nodePathKey : null;
		const activeLayers = useMemo(
			() =>
				getCanvasActiveOutlineTargets({
					targets: selectableOutlines,
					selectedSequenceKeys,
					sequenceKeysContainingSelection,
					hoveredNodePathKey: hoveredTimelineNodePathKey,
					measureAll,
				}),
			[
				hoveredTimelineNodePathKey,
				measureAll,
				selectableOutlines,
				selectedSequenceKeys,
				sequenceKeysContainingSelection,
			],
		);
		// Subscribe before filtering by the playback frame to avoid resubscribing
		// every frame when sequences enter or leave the composition.
		const runtimeControls = useMemo(
			() =>
				activeLayers.flatMap(({sequence}) =>
					sequence.controls ? [sequence.controls] : [],
				),
			[activeLayers],
		);
		const runtimeSnapshots = useEditorRuntimeValueSnapshots(runtimeControls);
		const valuesByStore = useMemo(
			() =>
				new Map(
					runtimeControls.map((controls, index) => [
						controls.runtimeValues,
						runtimeSnapshots[index],
					]),
				),
			[runtimeControls, runtimeSnapshots],
		);
		// Optimistic values move and crop the elements; deriving the targets from them
		// re-measures the outlines after each preview.
		const targets = useMemo(
			() =>
				getCanvasOutlineLayoutTargets({
					selectableOutlines: getCanvasVisibleOutlineTargets({
						targets: activeLayers,
						timelinePosition: frame,
					}),
					selectedSequenceKeys,
					sequenceKeysContainingSelection,
					targetKey: null,
				}).map((target) => {
					const values = target.sequence.controls
						? (valuesByStore.get(target.sequence.controls.runtimeValues) ?? {})
						: {};
					const optimisticValues =
						target.registeredNodePathInfo === null
							? {}
							: getDragOverrides(
									target.registeredNodePathInfo.sequenceSubscriptionKey,
								);
					const cropValue = (key: string) => {
						const optimisticValue = Internals.resolveDragOverrideValue({
							dragOverrideValue: optimisticValues[key],
							frame:
								(frame - target.keyframeDisplayOffset) *
								target.keyframePlaybackRate,
						});
						const value =
							optimisticValue.type === 'resolved'
								? optimisticValue.value
								: values[key];
						return typeof value === 'number' && Number.isFinite(value)
							? value
							: 0;
					};

					return {
						...target,
						crop: Internals.resolveSequenceCrop({
							cropLeft: cropValue('cropLeft'),
							cropRight: cropValue('cropRight'),
							cropTop: cropValue('cropTop'),
							cropBottom: cropValue('cropBottom'),
						}),
					};
				}),
			[
				activeLayers,
				frame,
				getDragOverrides,
				selectedSequenceKeys,
				sequenceKeysContainingSelection,
				valuesByStore,
			],
		);
		const {outlinesForRendering, outlinesByKey, targetsByKey} =
			useCanvasOutlines({
				contentRoot,
				targets,
				sequences,
				hoverController: controller.hover,
				freezeOrder: dragging,
			});
		useLayoutEffect(() => {
			measuredRef.current = {targets, outlinesByKey};
		}, [measuredRef, outlinesByKey, targets]);
		return (
			<>
				{outlinesForRendering.map((outline) => {
					const target = targetsByKey.get(outline.key);
					return target ? (
						<CanvasOutlineElement
							key={outline.key}
							controller={controller}
							containerRef={containerRef}
							outline={scaleCanvasOutline(outline, scale)}
							target={target}
							selectableItems={selectableItems}
							dragging={dragging}
							editing={editing}
						/>
					) : null;
				})}
			</>
		);
	},
);

export const CanvasOutlineOverlay = React.memo(
	({
		controller,
		resolveSequenceNodePathInfo,
		onChangeCommitted,
		getSequencePropStatuses,
	}: {
		readonly controller: EditorController;
		readonly resolveSequenceNodePathInfo: EditorSequenceNodePathResolver;
		readonly onChangeCommitted: EditorSequencePropsChangeHandler | null;
		readonly getSequencePropStatuses: EditorSequencePropStatusResolver | null;
	}) => {
		const containerRef = useRef<SVGSVGElement | null>(null);
		const canvasContent = useContext(PlayerInternals.CanvasContentContext);
		const [container, setContainer] = useState<SVGSVGElement | null>(null);
		const attachContainer = useCallback((element: SVGSVGElement | null) => {
			containerRef.current = element;
			setContainer(element);
		}, []);
		const [hovered, setHovered] = useState(false);
		// The scale is captured when a drag starts; the snap lines are drawn
		// in composition pixels and stay aligned for the whole gesture.
		const [dragScale, setDragScale] = useState<number | null>(null);
		const dragging = dragScale !== null;
		const [snapPoints, setSnapPoints] = useState<
			readonly CanvasOutlineSnapPoint[]
		>([]);
		const tracks = useSyncExternalStore(
			controller.layers.subscribe,
			controller.layers.getSnapshot,
			controller.layers.getSnapshot,
		);
		const selection = useEditorSelection(controller.selection);
		const hover = useEditorHover(controller.hover);
		const videoConfig = Internals.useUnsafeVideoConfig();
		const compositionWidth = videoConfig?.width ?? 1;
		const compositionHeight = videoConfig?.height ?? 1;
		const {getCurrentFrame} = PlayerInternals.usePlayerMethods();
		const {getDragOverrides} = useContext(
			Internals.VisualModeDragOverridesContext,
		);
		const sequences = useMemo(
			() => tracks.map(({sequence}) => sequence),
			[tracks],
		);
		const resolvedTracks = useMemo(
			() =>
				tracks.map((track, index) => ({
					...track,
					nodePathInfo: resolveSequenceNodePathInfo({track, index}),
				})),
			[resolveSequenceNodePathInfo, tracks],
		);
		const selectableOutlines = useMemo(
			() =>
				getCanvasSelectableOutlines({
					tracks,
					timelinePosition: null,
					resolveSequenceNodePathInfo,
				}),
			[resolveSequenceNodePathInfo, tracks],
		);
		const selectableItems = useMemo(
			() =>
				resolvedTracks.flatMap(({nodePathInfo}): EditorSelectionItem[] =>
					nodePathInfo === null || nodePathInfo.auxiliaryKeys.length !== 0
						? []
						: [{type: 'sequence', nodePathInfo}],
				),
			[resolvedTracks],
		);
		useEffect(() => {
			controller.hover.setHoveredSequence((current) => {
				if (current === null) {
					return current;
				}

				return selectableItems.some(
					(item) =>
						item.type !== 'guide' &&
						(current.source === 'timeline'
							? timelineSequenceNodePathToKey(
									item.nodePathInfo.sequenceSubscriptionKey,
								) === current.nodePathKey
							: getEditorSequenceSelectionKey(item.nodePathInfo) ===
								current.key),
				)
					? current
					: null;
			});
		}, [controller.hover, selectableItems]);
		useEffect(() => {
			const ownerWindow = containerRef.current?.ownerDocument.defaultView;
			const clearHover = () => {
				setHovered(false);
				controller.hover.clear(null);
			};

			ownerWindow?.addEventListener('blur', clearHover);

			return () => {
				ownerWindow?.removeEventListener('blur', clearHover);
				controller.hover.clear('canvas');
			};
		}, [controller.hover]);

		// Gestures read the latest state through refs so the outline elements
		// keep a stable editing object.
		const latestRef = useRef({
			selectableOutlines,
			onChangeCommitted,
			getSequencePropStatuses,
			compositionWidth,
			compositionHeight,
			getDragOverrides,
		});
		useLayoutEffect(() => {
			latestRef.current = {
				selectableOutlines,
				onChangeCommitted,
				getSequencePropStatuses,
				compositionWidth,
				compositionHeight,
				getDragOverrides,
			};
		}, [
			compositionHeight,
			compositionWidth,
			getDragOverrides,
			getSequencePropStatuses,
			onChangeCommitted,
			selectableOutlines,
		]);
		const measuredRef = useRef<MeasuredOutlines>({
			targets: [],
			outlinesByKey: new Map(),
		});
		const editingEnabled = onChangeCommitted !== null;
		const editing = useMemo((): OverlayEditing => {
			const getMove: OverlayEditing['getMove'] = (outlines) =>
				getEditorCanvasLayerMove({
					layers: outlines.map((outline) => ({
						...outline,
						nodePathInfo: outline.registeredNodePathInfo,
					})),
					frame: getCurrentFrame(),
					getSequencePropStatuses: latestRef.current.getSequencePropStatuses,
					getOptimisticValues: ({sequenceSubscriptionKey}) =>
						latestRef.current.getDragOverrides(sequenceSubscriptionKey),
				});
			const getScale = () => {
				const width = containerRef.current?.getBoundingClientRect().width;
				return width ? width / latestRef.current.compositionWidth : 1;
			};

			return {
				enabled: editingEnabled,
				getScale,
				getMove,
				getSelectedMove: () => {
					const selectedKeys = getEditorSequenceKeysContainingSelection(
						controller.selection.getSnapshot().selectedItems,
					);
					return getMove(
						latestRef.current.selectableOutlines.filter(({key}) =>
							selectedKeys.has(key),
						),
					);
				},
				getMovedOutlines: () => {
					const {targets, outlinesByKey} = measuredRef.current;
					const scale = getScale();
					return targets.flatMap((target) => {
						if (
							(!target.selected && !target.containsSelection) ||
							!canStartMove(getMove([target]))
						) {
							return [];
						}

						const outline = outlinesByKey.get(target.key);
						return outline === undefined
							? []
							: [scaleCanvasOutline(outline, scale)];
					});
				},
				getCompositionSize: () => ({
					compositionWidth: latestRef.current.compositionWidth,
					compositionHeight: latestRef.current.compositionHeight,
				}),
				onDraggingChange: (nextDragging) => {
					setDragScale(nextDragging ? getScale() : null);
				},
				onSnapPointsChange: setSnapPoints,
				commitChanges: (changes, layers) => {
					const handler = latestRef.current.onChangeCommitted;
					if (handler !== null && changes.length > 0) {
						handler(changes);
						return;
					}

					for (const {nodePathInfo} of layers) {
						controller.optimisticValues.clear(nodePathInfo);
					}
				},
			};
		}, [
			controller.optimisticValues,
			controller.selection,
			editingEnabled,
			getCurrentFrame,
		]);

		// Arrow keys nudge the selection by one pixel, ten with Shift. The
		// values are committed when the key is released.
		const nudgeRef = useRef<
			Parameters<typeof getEditorCanvasLayerMoveChanges>[0] | null
		>(null);
		const finishNudge = useCallback(() => {
			const nudge = nudgeRef.current;
			if (nudge === null) {
				return;
			}

			nudgeRef.current = null;
			editing.commitChanges(
				getEditorCanvasLayerMoveChanges(nudge).changes,
				nudge.move.layers,
			);
		}, [editing]);
		useEffect(() => finishNudge, [finishNudge]);
		const onKeyDown = useCallback(
			(event: React.KeyboardEvent<SVGSVGElement>) => {
				if (event.key === 'Escape') {
					event.preventDefault();
					event.stopPropagation();
					controller.selection.clear();
					return;
				}

				const delta = getEditorCanvasNudgeDelta(event);
				if (
					delta === null ||
					event.altKey ||
					event.metaKey ||
					event.ctrlKey ||
					!editing.enabled
				) {
					return;
				}

				const previous = nudgeRef.current ?? {
					move: editing.getSelectedMove(),
					deltaX: 0,
					deltaY: 0,
				};
				const moves = previous.move.layers.length > 0;
				// A position that cannot be changed keeps the key, so that the
				// application does not seek while the user tries to move a layer.
				if (
					!canStartMove(previous.move) &&
					!previous.move.reasons.includes('computed')
				) {
					return;
				}

				event.preventDefault();
				event.stopPropagation();
				if (!moves) {
					return;
				}

				nudgeRef.current = {
					move: previous.move,
					deltaX: previous.deltaX + delta.deltaX,
					deltaY: previous.deltaY + delta.deltaY,
				};
				for (const optimisticValue of getEditorCanvasLayerMoveChanges(
					nudgeRef.current,
				).optimisticValues) {
					controller.optimisticValues.set(optimisticValue);
				}
			},
			[controller.optimisticValues, controller.selection, editing],
		);
		const onKeyUp = useCallback(
			(event: React.KeyboardEvent<SVGSVGElement>) => {
				if (
					getEditorCanvasNudgeDelta(event) === null ||
					nudgeRef.current === null
				) {
					return;
				}

				event.preventDefault();
				event.stopPropagation();
				finishNudge();
			},
			[finishNudge],
		);

		const {measurementActive, measureAllOutlines} = getCanvasOutlineActivity({
			canvasHovered: hovered,
			dragging,
			contextMenuOpen: false,
			hasSelection: selection.selectedItems.some(
				(item) => item.type !== 'guide' && item.type !== 'marker',
			),
			hoveredSequence: hover,
		});
		return (
			<svg
				ref={attachContainer}
				style={overlayStyle}
				width="100%"
				height="100%"
				tabIndex={0}
				role="group"
				aria-label="Canvas selection"
				onPointerEnter={() => setHovered(true)}
				onPointerLeave={() => {
					setHovered(false);
					controller.hover.clear('canvas');
				}}
				onPointerDown={(event) => {
					if (event.button !== 0) {
						return;
					}

					event.preventDefault();
					event.stopPropagation();
					containerRef.current?.focus({preventScroll: true});
					controller.selection.clear();
				}}
				onDoubleClick={(event) => event.stopPropagation()}
				onKeyDown={onKeyDown}
				onKeyUp={onKeyUp}
				onBlur={finishNudge}
			>
				{measurementActive &&
				container !== null &&
				canvasContent?.rootRef.current ? (
					<ActiveCanvasOutlines
						controller={controller}
						containerRef={containerRef}
						contentRoot={canvasContent.rootRef.current}
						scale={canvasContent.scale}
						selectableOutlines={selectableOutlines}
						sequences={sequences}
						selectableItems={selectableItems}
						measureAll={measureAllOutlines}
						dragging={dragging}
						editing={editing}
						measuredRef={measuredRef}
					/>
				) : null}
				{dragScale === null ? null : (
					<CanvasOutlineSnapLines
						compositionHeight={compositionHeight}
						compositionWidth={compositionWidth}
						scale={dragScale}
						snapPoints={snapPoints}
						color={SNAP_COLOR}
					/>
				)}
			</svg>
		);
	},
);
