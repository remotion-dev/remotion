import {isCanvasOutlineDragPastThreshold} from './outline-translate-drag';
import {
	isPointerSessionRelease,
	startCapturedPointerSession,
} from './pointer-session';

/**
 * The pointer loop of every drag on the canvas: the threshold, pointer
 * capture, Escape and the end. What a drag changes is up to the caller.
 */
export const startCanvasPointerDrag = ({
	event,
	captureTarget,
	onPointerMove,
	onUpdate,
	onDragStart,
	onDragEnd,
}: {
	readonly event: Pick<
		PointerEvent,
		'button' | 'pointerId' | 'clientX' | 'clientY'
	>;
	readonly captureTarget: Element;
	/** Called on every pointer move before `onUpdate()`, to read modifier keys. */
	readonly onPointerMove: ((moveEvent: PointerEvent) => void) | null;
	/** Called once the pointer moved past the threshold, with the distance from the press in screen pixels. */
	readonly onUpdate: (delta: {
		readonly deltaX: number;
		readonly deltaY: number;
	}) => void;
	readonly onDragStart: (() => void) | null;
	/** Called once, also after a click and a cancellation. */
	readonly onDragEnd: (end: {
		readonly released: boolean;
		readonly dragged: boolean;
	}) => void;
}): {
	readonly cancel: () => void;
	/** Runs `onUpdate()` again with the last distance, e.g. after a key changed. */
	readonly update: () => void;
} => {
	const {clientX, clientY} = event;
	let deltaX = 0;
	let deltaY = 0;
	let dragged = false;

	const update = () => {
		if (!dragged) {
			if (!isCanvasOutlineDragPastThreshold({deltaX, deltaY})) {
				return;
			}

			dragged = true;
			onDragStart?.();
		}

		onUpdate({deltaX, deltaY});
	};

	// Assigned once the listener that it removes exists.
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
			deltaX = moveEvent.clientX - clientX;
			deltaY = moveEvent.clientY - clientY;
			onPointerMove?.(moveEvent);
			update();
		},
		onEnd: (reason, endEvent) => {
			window.removeEventListener('keydown', onEscape, true);
			onDragEnd({
				released: isPointerSessionRelease(reason, endEvent),
				dragged,
			});
		},
	});
	window.addEventListener('keydown', onEscape, true);

	return {cancel, update};
};
