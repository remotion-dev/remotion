import React from 'react';
import ReactDOM from 'react-dom';
import {BACKGROUND, SHADOW_BLACK} from '../helpers/colors';
import {observeHover} from '../helpers/observe-hover';
import {SidebarContext} from '../state/sidebar';
import {useZIndex} from '../state/z-index';
import {isAssetDragEvent, isCompositionDragEvent} from './drop-handler-data';
import {ExplorerPanel} from './ExplorerPanel';
import {SIDEBAR_OVERLAY_WIDTH} from './layout';
import {MENU_TOOLBAR_HEIGHT} from './menu-toolbar-height';

const overlay: React.CSSProperties = {
	position: 'fixed',
	top: MENU_TOOLBAR_HEIGHT,
	left: 0,
	right: 0,
	height: `calc(100% - ${MENU_TOOLBAR_HEIGHT}px)`,
};

const panel: React.CSSProperties = {
	position: 'fixed',
	top: MENU_TOOLBAR_HEIGHT,
	left: 0,
	width: SIDEBAR_OVERLAY_WIDTH,
	height: `calc(100% - ${MENU_TOOLBAR_HEIGHT}px)`,
	overflow: 'hidden',
	pointerEvents: 'auto',
	outline: 'none',
	background: BACKGROUND,
	boxShadow: SHADOW_BLACK,
};

export default function MobilePanel({
	readOnlyStudio,
	preview,
	onClose,
}: {
	readOnlyStudio: boolean;
	preview: boolean;
	onClose: () => void;
}) {
	const {getPortal, currentZIndex, highestZIndex} = useZIndex();
	const {selectedSidebarPanel, onLeftSidebarHoverChange} =
		React.useContext(SidebarContext);
	const panelRef = React.useRef<HTMLDivElement>(null);
	const [drag, setDrag] = React.useState<'inside' | 'outside' | null>(null);
	const dragging = drag !== null;
	const draggingOut = drag === 'outside';
	const pauseHover = preview && (dragging || highestZIndex > currentZIndex);

	React.useLayoutEffect(() => {
		const panelElement = panelRef.current;
		if (!dragging || !panelElement) {
			return;
		}

		// Keep the native drag source mounted while revealing the canvas below it.
		const rightEdge = panelElement.offsetWidth;
		let outside = false;
		const onDragOver = (event: DragEvent) => {
			if (
				!outside &&
				event.clientX >= rightEdge &&
				(isAssetDragEvent(event) || isCompositionDragEvent(event))
			) {
				outside = true;
				setDrag('outside');
			}
		};

		const onDragEnd = (event: DragEvent) => {
			if (outside || (preview && event.clientX >= rightEdge)) {
				onClose();
			} else {
				setDrag(null);
			}
		};

		window.addEventListener('dragenter', onDragOver, true);
		window.addEventListener('dragover', onDragOver, true);
		window.addEventListener('dragend', onDragEnd, true);
		return () => {
			window.removeEventListener('dragenter', onDragOver, true);
			window.removeEventListener('dragover', onDragOver, true);
			window.removeEventListener('dragend', onDragEnd, true);
		};
	}, [dragging, onClose, preview]);

	React.useLayoutEffect(() => {
		const panelElement = panelRef.current;
		if (!panelElement) {
			return;
		}

		// Native drags cancel pointer events and menus render outside the panel.
		if (pauseHover) {
			onLeftSidebarHoverChange(true);
			return;
		}

		const originalToggle = document
			.querySelector('[data-sidebar-toggle="left"]')
			?.closest('button');
		if (preview) {
			if (
				!panelElement.matches(':hover') &&
				!originalToggle?.matches(':hover')
			) {
				onLeftSidebarHoverChange(false);
			}

			return observeHover({
				element: panelElement,
				onHoverChange: onLeftSidebarHoverChange,
			});
		}

		if (!panelElement.contains(document.activeElement)) {
			panelElement.focus();
		}

		return () => {
			if (
				document.activeElement === document.body ||
				panelElement.contains(document.activeElement)
			) {
				originalToggle?.focus();
			}
		};
	}, [preview, pauseHover, onLeftSidebarHoverChange]);

	const onPointerDown = React.useCallback(
		(event: React.PointerEvent<HTMLDivElement>) => {
			event.stopPropagation();
		},
		[],
	);

	return ReactDOM.createPortal(
		<div
			style={{
				...overlay,
				pointerEvents: preview || draggingOut ? 'none' : 'auto',
			}}
			inert={draggingOut}
			className="css-reset"
			onPointerDown={onPointerDown}
			onClick={(event) => {
				if (event.target === event.currentTarget) {
					onClose();
				}
			}}
		>
			<div
				ref={panelRef}
				className="__remotion-sidebar-overlay"
				onDragStart={(event) => {
					if (!event.defaultPrevented) {
						setDrag('inside');
					}
				}}
				onDropCapture={() => setDrag(null)}
				role="dialog"
				aria-label={selectedSidebarPanel}
				tabIndex={-1}
				data-canvas-drop-occluder
				style={draggingOut ? {...panel, opacity: 0} : panel}
			>
				<ExplorerPanel
					readOnlyStudio={readOnlyStudio}
					onCompositionSelected={onClose}
				/>
			</div>
		</div>,
		getPortal(),
	);
}
