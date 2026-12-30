import {makeDragData} from './drag-data';
import type {StudioElementPayload} from './element-payload';

export const elementLibraryFrameName = 'remotion-studio-element-library';

// Chromium doesn't deliver native drag events from a cross-origin iframe to
// its parent. Cancel the native drag while the source still owns the pointer.
const dragInParentStudio = (
	event: DragEvent,
	payload: StudioElementPayload,
) => {
	event.preventDefault();
	const {port1, port2} = new MessageChannel();
	window.parent.postMessage(
		{
			operation: 'drag-element',
			protocol: 'remotion-studio-protocol',
			protocolVersion: 1,
			payload,
		},
		'*',
		[port2],
	);

	const controller = new AbortController();
	const options = {capture: true, signal: controller.signal};
	// A canceled native drag can still click the link or button it started on.
	const suppressClick = (click: MouseEvent) => {
		if (click.detail === 0) return;
		click.preventDefault();
		click.stopImmediatePropagation();
	};

	window.addEventListener('click', suppressClick, {capture: true, once: true});
	window.addEventListener(
		'pointerdown',
		() => {
			window.removeEventListener('click', suppressClick, true);
		},
		{capture: true, once: true},
	);

	const finish = () => {
		port1.close();
		controller.abort();
	};

	const cancel = () => {
		port1.postMessage(null);
		finish();
	};

	const send = (pointer: PointerEvent) => {
		if (pointer.type === 'pointermove' && pointer.buttons === 0) {
			cancel();
			return;
		}

		port1.postMessage({
			type: pointer.type === 'pointerup' ? 'drop' : 'dragover',
			clientX: pointer.clientX,
			clientY: pointer.clientY,
			ctrlKey: pointer.ctrlKey,
			metaKey: pointer.metaKey,
		});
		if (pointer.type === 'pointerup') {
			finish();
		}
	};

	window.addEventListener('pointermove', send, options);
	window.addEventListener('pointerup', send, options);
	window.addEventListener('pointercancel', cancel, options);
	window.addEventListener('blur', cancel, {signal: controller.signal});
	window.addEventListener('pagehide', cancel, options);
	window.addEventListener(
		'keydown',
		(e) => {
			if (e.key === 'Escape') cancel();
		},
		options,
	);
};

export const setStudioDragData = ({
	dataTransfer,
	payload,
}: {
	readonly dataTransfer: Pick<DataTransfer, 'effectAllowed' | 'setData'>;
	readonly payload: StudioElementPayload;
}): void => {
	const dragData = makeDragData({
		type: 'element',
		...payload.element,
		durationInFrames: payload.durationInFrames,
	});

	dataTransfer.effectAllowed = 'copy';
	dataTransfer.setData(dragData.mimeType, dragData.payload);
	dataTransfer.setData('text/plain', dragData.payload);

	if (
		typeof window === 'undefined' ||
		window.parent === window ||
		window.name !== elementLibraryFrameName
	) {
		return;
	}

	const onDragStart = (event: DragEvent) => {
		if (event.dataTransfer === dataTransfer && !event.defaultPrevented) {
			dragInParentStudio(event, payload);
		}
	};

	window.addEventListener('dragstart', onDragStart, {once: true});
	window.setTimeout(
		() => window.removeEventListener('dragstart', onDragStart),
		0,
	);
};
