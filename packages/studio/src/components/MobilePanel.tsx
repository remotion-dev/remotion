import React from 'react';
import ReactDOM from 'react-dom';
import {BACKGROUND, SHADOW_BLACK} from '../helpers/colors';
import {SidebarContext} from '../state/sidebar';
import {useZIndex} from '../state/z-index';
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
	outline: 'none',
	background: BACKGROUND,
	boxShadow: SHADOW_BLACK,
};

export default function MobilePanel({
	readOnlyStudio,
	onClose,
}: {
	readOnlyStudio: boolean;
	onClose: () => void;
}) {
	const {getPortal} = useZIndex();
	const {selectedSidebarPanel} = React.useContext(SidebarContext);
	const panelRef = React.useRef<HTMLDivElement>(null);

	React.useEffect(() => {
		const panelElement = panelRef.current;
		const originalToggle = document
			.querySelector('[data-sidebar-toggle="left"]')
			?.closest('button');
		panelElement?.focus();

		return () => {
			if (
				document.activeElement === document.body ||
				panelElement?.contains(document.activeElement)
			) {
				originalToggle?.focus();
			}
		};
	}, []);

	const onPointerDown = React.useCallback(
		(event: React.PointerEvent<HTMLDivElement>) => {
			event.stopPropagation();
		},
		[],
	);

	return ReactDOM.createPortal(
		<div
			style={overlay}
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
				role="dialog"
				aria-label={selectedSidebarPanel}
				tabIndex={-1}
				data-canvas-drop-occluder
				style={panel}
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
