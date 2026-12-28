import React, {useCallback, useContext, useMemo, useState} from 'react';
import {Internals} from 'remotion';
import {getBrowserStudioOperations} from '../helpers/browser-studio-operations';
import {canShowUpdates} from '../helpers/can-show-updates';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {
	BACKGROUND,
	BORDER_BLACK,
	TIMELINE_BACKGROUND_COLOR,
	WARNING_COLOR,
	WHITE,
} from '../helpers/colors';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../helpers/hoverable';
import {useMobileLayout} from '../helpers/mobile-layout';
import {noop} from '../helpers/noop';
import {canEditStudioConfig} from '../helpers/settings-tab-availability';
import {getStudioExperimentalNewLayout} from '../helpers/studio-runtime-config';
import {useToolbarMenuStructure} from '../helpers/use-menu-structure';
import {useResponsiveSidebarStatus} from '../helpers/use-responsive-sidebar-status';
import {DeclareLicenseIcon} from '../icons/declare-license';
import {SelectedModalContext} from '../state/modals';
import {SidebarContext} from '../state/sidebar';
import {ActionTooltip} from './ActionTooltip';
import {CanvasTabs} from './CanvasTabs';
import {InlineAction} from './InlineAction';
import {Row} from './layout';
import {MENU_TOOLBAR_HEIGHT} from './menu-toolbar-height';
import type {MenuId} from './Menu/MenuItem';
import {MenuItem} from './Menu/MenuItem';
import {MenuBuildIndicator} from './MenuBuildIndicator';
import {QuickSwitcherButton} from './QuickSwitcher/QuickSwitcherButton';
import {SettingsButton} from './SettingsButton';
import {useSettings} from './SettingsContext';
import {SidebarCollapserControl} from './SidebarCollapserControls';
import {SplitterContext} from './Splitter/SplitterContext';
import {SPLITTER_HANDLE_SIZE} from './Splitter/SplitterHandle';
import {
	CompositionToolbarMenuItem,
	FileToolbarMenuItem,
	MobileToolbarMenuItem,
} from './ToolbarMenuItems';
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
	paddingLeft: 6,
	paddingRight: 6,
};

const classicRow: React.CSSProperties = {
	...row,
	borderBottom: BORDER_BLACK,
	backgroundColor: BACKGROUND,
};

const experimentalRow: React.CSSProperties = {
	...row,
	paddingLeft: 0,
	flexShrink: 0,
	backgroundColor: TIMELINE_BACKGROUND_COLOR,
};

const flex: React.CSSProperties = {
	flex: 1,
};

const menuItems: React.CSSProperties = {
	display: 'inline-flex',
	height: 24,
};

const DeclareLicenseButton: React.FC = () => {
	const {studioRuntimeConfig} = useSettings();
	const experimentalLayout = getStudioExperimentalNewLayout();
	const selectedModal = useContext(SelectedModalContext);
	const {canvasContent} = useContext(Internals.CompositionManager);
	const settingsOpen = experimentalLayout
		? canvasContent?.type === 'settings'
		: selectedModal?.type === 'settings';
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
				aria-haspopup={experimentalLayout ? undefined : 'dialog'}
				unhoveredColor={WARNING_COLOR}
				hoveredColor={WARNING_COLOR}
				renderAction={(color) => (
					<DeclareLicenseIcon
						color={color}
						width={20}
						height={20}
						style={{marginTop: experimentalLayout ? 0 : 1}}
					/>
				)}
				onClick={() => openSettings('license', null)}
			/>
		</ActionTooltip>
	);
};

const StudioNavigation: React.FC<{
	readonly readOnlyStudio: boolean;
	readonly showUpdates: boolean;
}> = ({readOnlyStudio, showUpdates}) => {
	const {position, collapsedDuringDrag} = useContext(SplitterContext);
	const {selectedSidebarPanel} = useContext(SidebarContext);
	const leftSidebarStatus = useResponsiveSidebarStatus('left');
	const [selected, setSelected] = useState<string | null>(null);
	const closeMenu = useCallback(() => setSelected(null), []);
	const [menu] = useToolbarMenuStructure(closeMenu, readOnlyStudio);
	return (
		<nav
			aria-label="Studio navigation"
			className="css-reset"
			style={{
				display: 'flex',
				alignItems: 'center',
				gap: 2,
				height: MENU_TOOLBAR_HEIGHT,
				width:
					leftSidebarStatus === 'expanded' &&
					collapsedDuringDrag !== 'left' &&
					position
						? position.positionInPixels + SPLITTER_HANDLE_SIZE
						: undefined,
				minWidth: 'max-content',
				padding: '0 6px',
				flexShrink: 0,
				backgroundColor: TIMELINE_BACKGROUND_COLOR,
			}}
		>
			<SidebarCollapserControl side="left" />
			<MenuItem
				id={menu.id}
				label={menu.label}
				leaveLeftPadding={menu.leaveLeftPadding}
				menu={menu}
				selected={selected !== null}
				onItemSelected={setSelected}
				onItemHovered={noop}
				onItemQuit={closeMenu}
				onPreviousMenu={noop}
				onNextMenu={noop}
			/>
			<QuickSwitcherButton
				variant="toolbar"
				mode={selectedSidebarPanel === 'assets' ? 'assets' : 'compositions'}
			/>
			<SettingsButton showUpdates={showUpdates} />
		</nav>
	);
};

const ClassicToolbarMenus: React.FC<{
	readonly readOnlyStudio: boolean;
	readonly mobileLayout: boolean;
}> = ({readOnlyStudio, mobileLayout}) => {
	const [selected, setSelected] = useState<string | null>(null);
	const itemHovered = useCallback(
		(itemId: MenuId) => {
			if (selected) {
				setSelected(itemId);
			}
		},
		[selected, setSelected],
	);

	const closeMenu = useCallback(() => {
		setSelected(null);
	}, []);

	const structure = useToolbarMenuStructure(closeMenu, readOnlyStudio);

	const menuIdsKey = structure.map((s) => s.id).join('|');
	const menus = useMemo(() => menuIdsKey.split('|') as MenuId[], [menuIdsKey]);

	const onPreviousMenu = useCallback(() => {
		setSelected((s) => {
			if (s === null) {
				return null;
			}

			return menus[(menus.indexOf(s as MenuId) + 1) % menus.length];
		});
	}, [menus]);

	const onNextMenu = useCallback(() => {
		setSelected((s) => {
			if (s === null) {
				return null;
			}

			if (menus.indexOf(s as MenuId) === 0) {
				return menus[menus.length - 1];
			}

			return menus[(menus.indexOf(s as MenuId) - 1) % menus.length];
		});
	}, [menus]);

	const onItemQuit = useCallback(() => {
		setSelected(null);
	}, [setSelected]);

	return (
		<div style={menuItems}>
			{structure.map((s) => {
				const props = {
					selected: selected === s.id,
					onItemSelected: setSelected,
					onItemHovered: itemHovered,
					onItemQuit,
					onPreviousMenu,
					onNextMenu,
				};
				if (mobileLayout) {
					return (
						<MobileToolbarMenuItem
							key={s.id}
							{...props}
							closeMenu={closeMenu}
							readOnlyStudio={readOnlyStudio}
						/>
					);
				}

				if (s.id === 'file') {
					return (
						<FileToolbarMenuItem
							key={s.id}
							{...props}
							closeMenu={closeMenu}
							readOnlyStudio={readOnlyStudio}
						/>
					);
				}

				if (s.id === 'composition') {
					return (
						<CompositionToolbarMenuItem
							key={s.id}
							{...props}
							closeMenu={closeMenu}
							readOnlyStudio={readOnlyStudio}
						/>
					);
				}

				return (
					<MenuItem
						key={s.id}
						{...props}
						id={s.id}
						label={s.label}
						menu={s}
						leaveLeftPadding={s.leaveLeftPadding}
					/>
				);
			})}
		</div>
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
	const showUpdates = canShowUpdates({
		connectionStatus: previewServerState.type,
		isBrowserStudio: browserStudioOperations !== null,
		readOnlyStudio,
	});
	const showDeclareLicenseButton =
		ENABLE_DECLARE_LICENSE_BUTTON &&
		canEditStudioConfig({
			previewServerConnected: previewServerState.type === 'connected',
			isBrowserStudio: browserStudioOperations !== null,
			readOnlyStudio,
		});

	const mobileLayout = useMobileLayout();
	const experimentalLayout = getStudioExperimentalNewLayout();

	const fixedWidthRight: React.CSSProperties = useMemo(() => {
		return {
			...(mobileLayout
				? {width: 'fit-content'}
				: {
						width: '330px',
					}),
			display: 'flex',
			alignItems: 'center',
			justifyContent: 'flex-end',
		};
	}, [mobileLayout]);

	const fixedWidthLeft: React.CSSProperties = useMemo(() => {
		return {
			...(mobileLayout
				? {minWidth: '0px'}
				: {
						minWidth: '330px',
					}),
			display: 'flex',
			flexShrink: 0,
			alignItems: 'center',
			justifyContent: 'flex-start',
		};
	}, [mobileLayout]);

	if (experimentalLayout) {
		return (
			<Row
				align="center"
				className="css-reset"
				style={experimentalRow}
				onPointerDown={onPointerDown}
			>
				<StudioNavigation
					readOnlyStudio={readOnlyStudio}
					showUpdates={showUpdates}
				/>
				<div style={{flex: 1, minWidth: 0}}>
					<CanvasTabs />
				</div>
				<div style={{display: 'flex', flexShrink: 0, alignItems: 'center'}}>
					<UndoRedoButtons sourceAvailable={sourceAvailable} />
					{showDeclareLicenseButton ? <DeclareLicenseButton /> : null}
					<MenuBuildIndicator mobileLayout={mobileLayout} />
					<SidebarCollapserControl side="right" />
				</div>
			</Row>
		);
	}

	return (
		<Row
			align="center"
			className="css-reset"
			style={classicRow}
			onPointerDown={onPointerDown}
		>
			<div style={fixedWidthLeft}>
				<SidebarCollapserControl side="left" />
				<ClassicToolbarMenus
					readOnlyStudio={readOnlyStudio}
					mobileLayout={mobileLayout}
				/>
			</div>
			{mobileLayout ? null : <div style={flex} />}
			<MenuBuildIndicator mobileLayout={mobileLayout} />
			<div style={flex} />
			<div style={fixedWidthRight}>
				<UndoRedoButtons sourceAvailable={sourceAvailable} />
				{showDeclareLicenseButton ? <DeclareLicenseButton /> : null}
				<SettingsButton showUpdates={showUpdates} />
				<SidebarCollapserControl side="right" />
			</div>
		</Row>
	);
});
