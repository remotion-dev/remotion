import {isCanvasOutlineDragPastThreshold} from './outline-translate-drag';
import {
	isPointerSessionRelease,
	startCapturedPointerSession,
} from './pointer-session';

export const startCanvasPointerDrag = ({
	event,
	captureTarget,
	threshold,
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
	/** `null`: the first move starts the drag. */
	readonly threshold: 'outline' | null;
	readonly onPointerMove: ((moveEvent: PointerEvent) => void) | null;
	readonly onUpdate: (delta: {
		readonly deltaX: number;
		readonly deltaY: number;
	}) => void;
	readonly onDragStart: (() => void) | null;
	readonly onDragEnd: (end: {
		readonly released: boolean;
		readonly dragged: boolean;
	}) => void;
}): {
	readonly cancel: () => void;
	readonly update: () => void;
} => {
	const {clientX, clientY} = event;
	let deltaX = 0;
	let deltaY = 0;
	let dragged = false;

	const update = () => {
		if (!dragged) {
			if (
				threshold !== null &&
				!isCanvasOutlineDragPastThreshold({deltaX, deltaY})
			) {
				return;
			}

			dragged = true;
			onDragStart?.();
		}

		onUpdate({deltaX, deltaY});
	};

	let cancel: () => void = () => undefined;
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
