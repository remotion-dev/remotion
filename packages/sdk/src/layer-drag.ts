import type {EditorOptimisticValuesController} from './editor-controller';
import {getEditorLayerMoveChanges, type EditorLayerMove} from './layer-move';
import type {CanvasOutline} from './outline-geometry';
import {getCanvasOutlineSelectionInteraction} from './outline-interaction';
import {
	findCanvasOutlineSnap,
	getCanvasOutlineSnapTargets,
	type CanvasOutlineSnapGuide,
	type CanvasOutlineSnapPoint,
} from './outline-snap';
import {
	applyCanvasOutlineDragAxisLock,
	isCanvasOutlineDragPastThreshold,
} from './outline-translate-drag';
import {
	isPointerSessionRelease,
	startCapturedPointerSession,
} from './pointer-session';
import type {EditorSelectionInteraction} from './selection';
import type {EditorSequencePropChange} from './sequence-props-change';

/** The pressed layer, or all selected layers. */
type DraggedLayers = 'pressed' | 'selected';

/**
 * Handles a pointer press on a layer of the canvas: selects the layer, and
 * moves it or the selection while the pointer is dragged. Shift locks the
 * movement to one axis. Returns a function that cancels the drag, or `null` if
 * the press cannot become a drag.
 */
export const startEditorLayerDrag = ({
	event,
	captureTarget,
	scale,
	selected,
	insideSelection,
	canMove,
	modifierMoves,
	onSelect,
	getMove,
	snapping,
	optimisticValues,
	onDragStart,
	onDragEnd,
}: {
	readonly event: Pick<
		PointerEvent,
		| 'button'
		| 'pointerId'
		| 'clientX'
		| 'clientY'
		| 'shiftKey'
		| 'metaKey'
		| 'ctrlKey'
		| 'preventDefault'
		| 'stopPropagation'
	>;
	readonly captureTarget: Element;
	/** Screen pixels per composition pixel. */
	readonly scale: number;
	/** Whether the pressed layer itself is selected. */
	readonly selected: boolean;
	/**
	 * Whether the press is inside the selection although the pressed layer is
	 * not selected itself, for example because it covers a selected layer. A
	 * click then selects the pressed layer, and a drag moves the selection.
	 */
	readonly insideSelection: boolean;
	/** Whether the pressed layer can be moved. */
	readonly canMove: boolean;
	/** Whether Command or Ctrl is held to move the selection, not to change it. */
	readonly modifierMoves: boolean;
	readonly onSelect: (interaction: EditorSelectionInteraction) => void;
	/**
	 * Called at most once. If the press selects the layer at once, `onSelect()`
	 * was called before. No drag starts if it returns `null`.
	 */
	readonly getMove: (layers: DraggedLayers) => EditorLayerMove | null;
	readonly snapping: {
		readonly compositionWidth: number;
		readonly compositionHeight: number;
		readonly guides: readonly CanvasOutlineSnapGuide[];
		/**
		 * Called once after `getMove()`. The corners of the layers that move, in
		 * screen pixels from the top left corner of the composition. Their common
		 * bounding box snaps.
		 */
		readonly getOutlines: (
			layers: DraggedLayers,
		) => readonly Pick<CanvasOutline, 'points'>[];
		readonly onSnapPointsChange: (
			snapPoints: readonly CanvasOutlineSnapPoint[],
		) => void;
	} | null;
	readonly optimisticValues: EditorOptimisticValuesController;
	readonly onDragStart: (() => void) | null;
	/** Called once if a drag was possible, also after a click and a cancellation. */
	readonly onDragEnd: (end: {
		/**
		 * The values that differ from the source. Empty if the pointer did not move
		 * far enough or returned to the start, and if the drag was cancelled. The
		 * optimistic values are cleared then.
		 */
		readonly changes: readonly EditorSequencePropChange[];
		readonly dragged: boolean;
	}) => void;
}): (() => void) | null => {
	if (event.button !== 0) {
		return null;
	}

	event.preventDefault();
	event.stopPropagation();

	const interaction: EditorSelectionInteraction = modifierMoves
		? {mode: 'replace'}
		: getCanvasOutlineSelectionInteraction(event);
	const replacesSelection = interaction.mode === 'replace';
	const selectsOnRelease = replacesSelection && !selected && insideSelection;
	if (!selectsOnRelease && (!selected || !replacesSelection)) {
		onSelect(interaction);
	}

	if (!replacesSelection || (!canMove && !selectsOnRelease)) {
		return null;
	}

	const draggedLayers = selected || selectsOnRelease ? 'selected' : 'pressed';
	const move = getMove(draggedLayers);
	if (move === null) {
		if (selectsOnRelease) {
			onSelect(interaction);
		}

		return null;
	}

	const {clientX, clientY} = event;
	const snapOutlines = snapping?.getOutlines(draggedLayers) ?? [];
	const snapTargets =
		snapping === null ? [] : getCanvasOutlineSnapTargets(snapping);
	let screenDeltaX = 0;
	let screenDeltaY = 0;
	let axisLocked = false;
	let snappingDisabled = false;
	let dragged = false;
	let changes: readonly EditorSequencePropChange[] = [];

	const update = () => {
		if (!dragged) {
			if (
				!isCanvasOutlineDragPastThreshold({
					deltaX: screenDeltaX,
					deltaY: screenDeltaY,
				})
			) {
				return;
			}

			dragged = true;
			onDragStart?.();
		}

		let {deltaX, deltaY} = applyCanvasOutlineDragAxisLock({
			deltaX: screenDeltaX / scale,
			deltaY: screenDeltaY / scale,
			axisLocked,
		});

		if (snapping !== null && !snappingDisabled) {
			const horizontal = Math.abs(screenDeltaX) >= Math.abs(screenDeltaY);
			const snap = findCanvasOutlineSnap({
				allowX: !axisLocked || horizontal,
				allowY: !axisLocked || !horizontal,
				deltaX,
				deltaY,
				outlines: snapOutlines,
				scale,
				targets: snapTargets,
			});
			deltaX += snap.snapOffsetX ?? 0;
			deltaY += snap.snapOffsetY ?? 0;
			snapping.onSnapPointsChange(snap.activeSnapPoints);
		} else {
			snapping?.onSnapPointsChange([]);
		}

		const result = getEditorLayerMoveChanges({move, deltaX, deltaY});
		changes = result.changes;
		for (const optimisticValue of result.optimisticValues) {
			optimisticValues.set(optimisticValue);
		}
	};

	const onShiftChange = (keyEvent: KeyboardEvent) => {
		const nextAxisLocked = keyEvent.type === 'keydown';
		if (keyEvent.key !== 'Shift' || nextAxisLocked === axisLocked) {
			return;
		}

		axisLocked = nextAxisLocked;
		update();
	};

	// Assigned once the listeners that it removes exist.
	let cancel: () => void = () => undefined;
	// Runs before Escape reaches the shortcuts of the application.
	const onEscape = (keyEvent: KeyboardEvent) => {
		if (keyEvent.key === 'Escape') {
			keyEvent.preventDefault();
			keyEvent.stopImmediatePropagation();
			cancel();
		}
	};

	cancel = startCapturedPointerSession({
		event,
		captureTarget,
		onMove: (moveEvent) => {
			moveEvent.preventDefault();
			screenDeltaX = moveEvent.clientX - clientX;
			screenDeltaY = moveEvent.clientY - clientY;
			axisLocked = moveEvent.shiftKey;
			snappingDisabled =
				!modifierMoves && (moveEvent.metaKey || moveEvent.ctrlKey);
			update();
		},
		onEnd: (reason, endEvent) => {
			window.removeEventListener('keydown', onShiftChange);
			window.removeEventListener('keyup', onShiftChange);
			window.removeEventListener('keydown', onEscape, true);
			const released = isPointerSessionRelease(reason, endEvent);
			if (!released) {
				changes = [];
			}

			if (dragged) {
				snapping?.onSnapPointsChange([]);
				if (changes.length === 0) {
					for (const {nodePathInfo} of move.layers) {
						optimisticValues.clear(nodePathInfo);
					}
				}
			}

			onDragEnd({changes, dragged});
			if (selectsOnRelease && released && !dragged) {
				onSelect(interaction);
			}
		},
	});
	window.addEventListener('keydown', onShiftChange);
	window.addEventListener('keyup', onShiftChange);
	window.addEventListener('keydown', onEscape, true);

	return cancel;
};
