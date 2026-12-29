import React, {useCallback, useContext, useState} from 'react';
import {Internals} from 'remotion';
import {getBrowserStudioOperations} from '../helpers/browser-studio-operations';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {
	TIMELINE_BACKGROUND_COLOR,
	WARNING_COLOR,
	WHITE,
} from '../helpers/colors';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../helpers/hoverable';
import {canEditStudioConfig} from '../helpers/settings-tab-availability';
import {useToolbarMenuStructure} from '../helpers/use-menu-structure';
import {useResponsiveSidebarStatus} from '../helpers/use-responsive-sidebar-status';
import {DeclareLicenseIcon} from '../icons/declare-license';
import {SidebarContext} from '../state/sidebar';
import {ActionTooltip} from './ActionTooltip';
import {CanvasTabs} from './CanvasTabs';
import {InlineAction} from './InlineAction';
import {Row} from './layout';
import {MENU_TOOLBAR_HEIGHT} from './menu-toolbar-height';
import {MenuItem} from './Menu/MenuItem';
import {MenuBuildIndicator} from './MenuBuildIndicator';
import {useSettings} from './SettingsContext';
import {SidebarCollapserControl} from './SidebarCollapserControls';
import {SplitterContext} from './Splitter/SplitterContext';
import {SPLITTER_HANDLE_SIZE} from './Splitter/SplitterHandle';
import {UndoRedoButtons} from './UndoRedoButtons';
import {useOpenSettings} from './use-open-settings';

const ENABLE_DECLARE_LICENSE_BUTTON = false;

const row: React.CSSProperties = {
	alignItems: 'center',
	flexDirection: 'row',
	display: 'flex',
	color: WHITE,
	boxSizing: 'border-box',
	fontSize: 13,
	height: MENU_TOOLBAR_HEIGHT,
	paddingRight: 6,
	position: 'relative',
	paddingLeft: 0,
	flexShrink: 0,
	backgroundColor: TIMELINE_BACKGROUND_COLOR,
};

const DeclareLicenseButton: React.FC = () => {
	const {studioRuntimeConfig} = useSettings();
	const {canvasContent} = useContext(Internals.CompositionManager);
	const settingsOpen = canvasContent?.type === 'settings';
	const openSettings = useOpenSettings();

	if (settingsOpen || studioRuntimeConfig?.publicLicenseKey !== null) {
		return null;
	}

	return (
		<ActionTooltip
			label="Declare License"
			shortcut={null}
			delay={800}
			dismissOnClick
		>
			<InlineAction
				variant={null}
				className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
				aria-label="Declare License"
				unhoveredColor={WARNING_COLOR}
				hoveredColor={WARNING_COLOR}
				renderAction={(color) => (
					<DeclareLicenseIcon color={color} width={20} height={20} />
				)}
				onClick={() => openSettings('license', null)}
			/>
		</ActionTooltip>
	);
};

const StudioNavigation: React.FC<{
	readonly readOnlyStudio: boolean;
	readonly sourceAvailable: boolean;
}> = ({readOnlyStudio, sourceAvailable}) => {
	const {position, collapsedDuringDrag} = useContext(SplitterContext);
	const {leftSidebarOverlayOpen} = useContext(SidebarContext);
	const leftSidebarStatus = useResponsiveSidebarStatus('left');
	const [selected, setSelected] = useState(false);
	const closeMenu = useCallback(() => setSelected(false), []);
	const [menu] = useToolbarMenuStructure(closeMenu, readOnlyStudio);
	return (
		<nav
			aria-label="Studio navigation"
			className="css-reset"
			style={{
				display: 'flex',
				alignItems: 'center',
				flex: 1,
				minWidth: 0,
			}}
		>
			<div
				style={{
					display: 'flex',
					boxSizing: 'border-box',
					flexShrink: 0,
					paddingLeft: 8,
					paddingRight: 6 + SPLITTER_HANDLE_SIZE,
					gap: 4,
					width:
						leftSidebarStatus === 'expanded' &&
						!leftSidebarOverlayOpen &&
						collapsedDuringDrag !== 'left' &&
						position
							? position.positionInPixels + SPLITTER_HANDLE_SIZE
							: undefined,
				}}
			>
				<SidebarCollapserControl side="left" />
				<MenuItem
					menu={menu}
					selected={selected}
					setSelected={setSelected}
					onItemQuit={closeMenu}
				/>
				<div
					style={{display: 'flex', alignItems: 'center', marginLeft: 'auto'}}
				>
					<UndoRedoButtons sourceAvailable={sourceAvailable} />
				</div>
			</div>
			<div style={{flex: 1, minWidth: 0, marginRight: 3}}>
				<CanvasTabs />
			</div>
		</nav>
	);
};

const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
	if (
		e.target instanceof Element &&
		e.target.closest('button, a, input, select, textarea, [role="button"]')
	) {
		e.stopPropagation();
	}
};

export const MenuToolbar: React.FC<{
	readonly readOnlyStudio: boolean;
}> = React.memo(({readOnlyStudio}) => {
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const browserStudioOperations = getBrowserStudioOperations();
	const sourceAvailable =
		previewServerState.type === 'connected' &&
		(!readOnlyStudio || browserStudioOperations !== null);
	const showDeclareLicenseButton =
		ENABLE_DECLARE_LICENSE_BUTTON &&
		canEditStudioConfig({
			previewServerConnected: previewServerState.type === 'connected',
			isBrowserStudio: browserStudioOperations !== null,
			readOnlyStudio,
		});

	return (
		<Row
			align="center"
			className="css-reset"
			style={row}
			onPointerDown={onPointerDown}
		>
			<StudioNavigation
				readOnlyStudio={readOnlyStudio}
				sourceAvailable={sourceAvailable}
			/>
			<div style={{display: 'flex', flexShrink: 0, alignItems: 'center'}}>
				{showDeclareLicenseButton ? <DeclareLicenseButton /> : null}
				<SidebarCollapserControl side="right" />
			</div>
			<MenuBuildIndicator />
		</Row>
	);
});
