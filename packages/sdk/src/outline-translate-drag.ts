import type {EditorOptimisticValuesController} from './editor-controller';
import {getEditorLayerMoveChanges, type EditorLayerMove} from './layer-move';
import type {CanvasOutline} from './outline-geometry';
import {
	findCanvasOutlineSnap,
	type CanvasOutlineSnapPoint,
	type CanvasOutlineSnapTarget,
} from './outline-snap';
import {
	isPointerSessionRelease,
	startCapturedPointerSession,
} from './pointer-session';
import type {EditorSequencePropChange} from './sequence-props-change';

export const canvasOutlineDragThresholdPx = 4;

export const applyCanvasOutlineDragAxisLock = ({
	deltaX,
	deltaY,
	axisLocked,
}: {
	readonly deltaX: number;
	readonly deltaY: number;
	readonly axisLocked: boolean;
}) => {
	if (!axisLocked) {
		return {deltaX, deltaY};
	}

	if (Math.abs(deltaX) >= Math.abs(deltaY)) {
		return {deltaX, deltaY: 0};
	}

	return {deltaX: 0, deltaY};
};

export const isCanvasOutlineDragPastThreshold = ({
	deltaX,
	deltaY,
}: {
	readonly deltaX: number;
	readonly deltaY: number;
}) => {
	return Math.hypot(deltaX, deltaY) >= canvasOutlineDragThresholdPx;
};

export type CanvasOutlineTranslateDragSnapping = {
	/** The outlines being moved, in overlay pixels. */
	readonly outlines: readonly CanvasOutline[];
	readonly getTargets: () => readonly CanvasOutlineSnapTarget[];
	readonly onSnapPointsChange: (
		snapPoints: readonly CanvasOutlineSnapPoint[],
	) => void;
	/** Whether holding Command or Ctrl while dragging bypasses snapping. */
	readonly modifierDisablesSnapping: boolean;
};

export type CanvasOutlineTranslateDragEnd = {
	/**
	 * The values that differ from the source. Empty when the pointer did not
	 * move past the drag threshold or returned to the start; the optimistic values
	 * are cleared in that case. Otherwise, persist the changes and clear the
	 * optimistic values of every `nodePathInfo` afterwards.
	 */
	readonly changes: readonly EditorSequencePropChange[];
	readonly dragged: boolean;
	/** False when the gesture was cancelled, e.g. by the window losing focus. */
	readonly released: boolean;
};

/**
 * Moves the layers with the pointer. Shift locks the dominant axis, the
 * movement starts after `canvasOutlineDragThresholdPx`. Returns a function
 * that cancels the gesture.
 */
export const startCanvasOutlineTranslateDrag = ({
	event,
	captureTarget,
	move,
	scale,
	snapping,
	optimisticValues,
	onDragStart,
	onDragEnd,
}: {
	readonly event: Pick<
		PointerEvent,
		'button' | 'pointerId' | 'clientX' | 'clientY' | 'metaKey' | 'ctrlKey'
	>;
	readonly captureTarget: Element;
	readonly move: EditorLayerMove;
	/** Overlay pixels per composition pixel. */
	readonly scale: number;
	readonly snapping: CanvasOutlineTranslateDragSnapping | null;
	readonly optimisticValues: EditorOptimisticValuesController;
	readonly onDragStart: () => void;
	readonly onDragEnd: (end: CanvasOutlineTranslateDragEnd) => void;
}): (() => void) => {
	const startPointerX = event.clientX;
	const startPointerY = event.clientY;
	let currentPointerX = startPointerX;
	let currentPointerY = startPointerY;
	let axisLocked = false;
	let dragStarted = false;
	let snappingDisabled =
		snapping?.modifierDisablesSnapping === true &&
		(event.metaKey || event.ctrlKey);
	let snapTargets: readonly CanvasOutlineSnapTarget[] | null = null;
	let changes: readonly EditorSequencePropChange[] = [];

	const update = () => {
		const screenDeltaX = currentPointerX - startPointerX;
		const screenDeltaY = currentPointerY - startPointerY;
		if (!dragStarted) {
			if (
				!isCanvasOutlineDragPastThreshold({
					deltaX: screenDeltaX,
					deltaY: screenDeltaY,
				})
			) {
				return;
			}

			dragStarted = true;
			onDragStart();
		}

		const axisLockedDirection = axisLocked
			? Math.abs(screenDeltaX) >= Math.abs(screenDeltaY)
				? 'horizontal'
				: 'vertical'
			: null;
		let {deltaX, deltaY} = applyCanvasOutlineDragAxisLock({
			deltaX: screenDeltaX / scale,
			deltaY: screenDeltaY / scale,
			axisLocked,
		});

		if (snapping !== null && !snappingDisabled) {
			snapTargets ??= snapping.getTargets();
			const snapResult = findCanvasOutlineSnap({
				allowX: axisLockedDirection !== 'vertical',
				allowY: axisLockedDirection !== 'horizontal',
				deltaX,
				deltaY,
				outlines: snapping.outlines,
				scale,
				targets: snapTargets,
			});
			deltaX += snapResult.snapOffsetX ?? 0;
			deltaY += snapResult.snapOffsetY ?? 0;
			snapping.onSnapPointsChange(snapResult.activeSnapPoints);
		} else {
			snapping?.onSnapPointsChange([]);
		}

		const result = getEditorLayerMoveChanges({move, deltaX, deltaY});
		changes = result.changes;
		for (const optimisticValue of result.optimisticValues) {
			optimisticValues.set(optimisticValue);
		}
	};

	const onKeyChange = (keyEvent: KeyboardEvent) => {
		if (keyEvent.key !== 'Shift') {
			return;
		}

		const nextAxisLocked = keyEvent.type === 'keydown';
		if (nextAxisLocked === axisLocked) {
			return;
		}

		axisLocked = nextAxisLocked;
		update();
	};

	const end = startCapturedPointerSession({
		event,
		captureTarget,
		onMove: (moveEvent) => {
			moveEvent.preventDefault();
			currentPointerX = moveEvent.clientX;
			currentPointerY = moveEvent.clientY;
			axisLocked = moveEvent.shiftKey;
			snappingDisabled =
				snapping?.modifierDisablesSnapping === true &&
				(moveEvent.metaKey || moveEvent.ctrlKey);
			update();
		},
		onEnd: (reason, endEvent) => {
			window.removeEventListener('keydown', onKeyChange);
			window.removeEventListener('keyup', onKeyChange);
			if (dragStarted) {
				snapping?.onSnapPointsChange([]);
				if (changes.length === 0) {
					for (const {nodePathInfo} of move.layers) {
						optimisticValues.clear(nodePathInfo);
					}
				}
			}

			onDragEnd({
				changes,
				dragged: dragStarted,
				released: isPointerSessionRelease(reason, endEvent),
			});
		},
	});
	window.addEventListener('keydown', onKeyChange);
	window.addEventListener('keyup', onKeyChange);

	return end;
};
