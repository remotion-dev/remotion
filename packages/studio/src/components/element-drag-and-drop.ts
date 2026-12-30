import {
	setStudioDragData,
	StudioProtocolInternals,
	type ElementDragData,
	type StudioElementPayload,
} from '@remotion/studio-protocol';
import {
	BACKGROUND,
	BORDER_WHITE_ALPHA_12,
	SHADOW_BLACK,
	WHITE,
} from '../helpers/colors';

export const receiveElementDrag = ({
	iframe,
	port,
	payload,
	onDragChange,
}: {
	readonly iframe: HTMLIFrameElement;
	readonly port: MessagePort;
	readonly payload: StudioElementPayload;
	readonly onDragChange: ((dragging: boolean) => void) | null;
}) => {
	const dataTransfer = new DataTransfer();
	setStudioDragData({dataTransfer, payload});
	const label = document.createElement('div');
	label.textContent = payload.element.displayName;
	label.setAttribute('aria-hidden', 'true');
	Object.assign(label.style, {
		position: 'fixed',
		top: 0,
		left: 0,
		pointerEvents: 'none',
		zIndex: 12,
		background: BACKGROUND,
		border: BORDER_WHITE_ALPHA_12,
		borderRadius: '4px',
		boxShadow: SHADOW_BLACK,
		color: WHITE,
		font: '500 12px sans-serif',
		padding: '5px 8px',
		maxWidth: '180px',
		overflow: 'hidden',
		textOverflow: 'ellipsis',
		whiteSpace: 'nowrap',
	});
	onDragChange?.(true);
	let previewing = false;
	const clearPreview = () => {
		if (previewing) {
			document.dispatchEvent(new DragEvent('dragend'));
			previewing = false;
		}
	};

	const finish = () => {
		port.onmessage = null;
		port.close();
		label.remove();
		onDragChange?.(false);
		clearPreview();
	};

	port.onmessage = ({data}) => {
		if (
			(data?.type !== 'dragover' && data?.type !== 'drop') ||
			!Number.isFinite(data.clientX) ||
			!Number.isFinite(data.clientY)
		) {
			finish();
			return;
		}

		const rect = iframe.getBoundingClientRect();
		const clientX = rect.left + data.clientX;
		const clientY = rect.top + data.clientY;
		label.style.transform = `translate(${clientX + 12}px, ${clientY + 12}px)`;
		if (!label.isConnected) document.body.appendChild(label);
		const target = document
			.elementFromPoint(clientX, clientY)
			?.closest('.__remotion-element-drop-target, [data-timeline-scrollable]');
		if (target) {
			previewing = true;
			target.dispatchEvent(
				new DragEvent(data.type, {
					cancelable: true,
					dataTransfer,
					clientX,
					clientY,
					ctrlKey: data.ctrlKey === true,
					metaKey: data.metaKey === true,
				}),
			);
		} else {
			clearPreview();
		}

		if (data.type === 'drop') finish();
	};

	return finish;
};

export const mayHaveElementDragData = (dataTransfer: DataTransfer | null) => {
	const types = dataTransfer?.types ?? [];
	const metadata = StudioProtocolInternals.getDragPreviewMetadata(types);
	if (metadata !== null) {
		return metadata.type === 'element';
	}

	// Safari only exposes text/plain for cross-origin Element drags. Its
	// contents cannot be validated until drop, so allow a tentative dragover.
	// getElementDragData still validates the payload before installation.
	return Array.from(types).includes('text/plain');
};

export const getElementDragData = (
	dataTransfer: DataTransfer | null,
): ElementDragData | null => {
	if (!dataTransfer) {
		return null;
	}

	const parsed = StudioProtocolInternals.parseDragData(dataTransfer);
	return parsed?.type === 'element' ? parsed.data : null;
};
