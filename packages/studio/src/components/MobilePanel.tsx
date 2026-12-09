import React from 'react';
import ReactDOM from 'react-dom';
import {
	BACKGROUND,
	SHADOW_BLACK,
	TIMELINE_BACKGROUND_COLOR,
} from '../helpers/colors';
import {getStudioExperimentalNewLayout} from '../helpers/studio-runtime-config';
import {SidebarContext} from '../state/sidebar';
import {HigherZIndex, useZIndex} from '../state/z-index';
import {ACTIVITY_BAR_WIDTH} from './ActivityBar';
import {ExplorerPanel} from './ExplorerPanel';
import {MENU_TOOLBAR_HEIGHT} from './menu-toolbar-height';

const overlay: React.CSSProperties = {
	position: 'fixed',
	top: MENU_TOOLBAR_HEIGHT,
	left: 0,
	right: 0,
	height: `calc(100% - ${MENU_TOOLBAR_HEIGHT}px)`,
};

const fullHeightOverlay: React.CSSProperties = {
	position: 'fixed',
	inset: 0,
};

const panel: React.CSSProperties = {
	position: 'fixed',
	top: MENU_TOOLBAR_HEIGHT,
	left: 0,
	width: 'min(290px, calc(100% - 50px))',
	height: `calc(100% - ${MENU_TOOLBAR_HEIGHT}px)`,
	overflow: 'hidden',
	outline: 'none',
	background: BACKGROUND,
	boxShadow: SHADOW_BLACK,
};

const panelWithRail: React.CSSProperties = {
	...panel,
	top: 0,
	height: '100%',
	background: TIMELINE_BACKGROUND_COLOR,
	width: `min(100%, ${290 + ACTIVITY_BAR_WIDTH}px)`,
	display: 'flex',
};

export default function MobilePanel({
	readOnlyStudio,
	onClose,
	navigation,
}: {
	readOnlyStudio: boolean;
	onClose: () => void;
	navigation: React.ReactNode;
}) {
	const {getPortal} = useZIndex();
	const experimentalLayout = getStudioExperimentalNewLayout();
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
				const trigger = experimentalLayout
					? document.querySelector<HTMLButtonElement>(
							`button[data-sidebar-panel="${selectedSidebarPanel}"]`,
						)
					: originalToggle;
				trigger?.focus();
			}
		};
	}, [experimentalLayout, selectedSidebarPanel]);

	const onPointerDown = React.useCallback(
		(event: React.PointerEvent<HTMLDivElement>) => {
			event.stopPropagation();
		},
		[],
	);

	const onOutsideClick = React.useCallback(
		(target: Node) => {
			if (!experimentalLayout && target instanceof Element) {
				const toggleSelector = '[data-sidebar-toggle="left"]';
				if (
					target.closest(toggleSelector) ||
					target.closest('button')?.querySelector(toggleSelector)
				) {
					return;
				}
			}

			onClose();
		},
		[experimentalLayout, onClose],
	);

	return ReactDOM.createPortal(
		<div
			style={experimentalLayout ? fullHeightOverlay : overlay}
			className="css-reset"
			onPointerDown={onPointerDown}
		>
			<HigherZIndex onEscape={onClose} onOutsideClick={onOutsideClick}>
				<div
					ref={panelRef}
					role="dialog"
					aria-label={
						experimentalLayout ? selectedSidebarPanel : 'Composition browser'
					}
					aria-modal={experimentalLayout ? undefined : true}
					tabIndex={-1}
					data-canvas-drop-occluder
					style={experimentalLayout ? panelWithRail : panel}
				>
					{navigation}
					<ExplorerPanel
						readOnlyStudio={readOnlyStudio}
						onCompositionSelected={onClose}
					/>
				</div>
			</HigherZIndex>
		</div>,
		getPortal(),
	);
}
