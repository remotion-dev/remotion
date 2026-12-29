import React, {useCallback, useContext, useEffect} from 'react';
import {TIMELINE_BACKGROUND_COLOR} from '../helpers/colors';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../helpers/hoverable';
import {isMac} from '../helpers/is-mac';
import {useMobileLayout} from '../helpers/mobile-layout';
import {useKeybinding} from '../helpers/use-keybinding';
import {useResponsiveSidebarStatus} from '../helpers/use-responsive-sidebar-status';
import {EllipsisIcon} from '../icons/ellipsis';
import {SplitPanelIcon} from '../icons/split-panel';
import {EditorPanelContext, EditorPanelsContext} from '../state/editor-panels';
import {SidebarContext} from '../state/sidebar';
import {ActionTooltip} from './ActionTooltip';
import {CanvasTabs} from './CanvasTabs';
import {InlineAction} from './InlineAction';
import {InlineDropdown} from './InlineDropdown';
import {MENU_TOOLBAR_HEIGHT} from './menu-toolbar-height';
import {COLLAPSED_MENU_WIDTH} from './MenuToolbar';
import {getPanelShortcut, usePanelActions} from './panel-menu-items';
import {SidebarCollapserControl} from './SidebarCollapserControls';

const toolbar: React.CSSProperties = {
	height: MENU_TOOLBAR_HEIGHT,
	backgroundColor: TIMELINE_BACKGROUND_COLOR,
	display: 'flex',
	alignItems: 'center',
	flexShrink: 0,
	paddingRight: 6,
};

export const PanelToolbar: React.FC = () => {
	const {panels, dispatch} = useContext(EditorPanelsContext);
	const panel = useContext(EditorPanelContext)!;
	const {openBeside, getPanelItems, split} = usePanelActions();
	const {sidebarCollapsedDuringDrag} = useContext(SidebarContext);
	const separateRow = useMobileLayout() && split;
	const collapsed =
		useResponsiveSidebarStatus('left') === 'collapsed' ||
		sidebarCollapsedDuringDrag === 'left';
	const keybindings = useKeybinding();
	const shortcut = getPanelShortcut();
	const splitRight = useCallback(() => {
		if (panel.selected) {
			openBeside(panel.selected);
		}
	}, [openBeside, panel.selected]);
	useEffect(() => {
		const key = keybindings.registerKeybinding({
			event: 'keydown',
			key: '\\',
			commandCtrlKey: true,
			triggerIfInputFieldFocused: false,
			preventDefault: true,
			keepRegisteredWhenNotHighestContext: false,
			callback: (event) => {
				if (event.repeat) {
					return;
				}

				const other = panels.find((p) => p.id !== panel.id);
				if (other) {
					dispatch({type: 'focus', panelId: other.id});
				} else {
					splitRight();
				}
			},
		});
		return key.unregister;
	}, [dispatch, keybindings, panel.id, panels, splitRight]);

	return (
		<div
			className="css-reset"
			style={{
				...toolbar,
				paddingLeft:
					!separateRow && collapsed && panel.id === panels[0].id
						? COLLAPSED_MENU_WIDTH
						: 3,
			}}
			onPointerDown={(e) => e.stopPropagation()}
		>
			<div style={{flex: 1, minWidth: 0, marginRight: 3}}>
				<CanvasTabs />
			</div>
			{split ? (
				<ActionTooltip
					label="Panel actions"
					shortcut={null}
					delay={800}
					dismissOnClick
				>
					<InlineDropdown
						placement="bottom-right"
						aria-label="Panel actions"
						className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
						renderAction={(color) => (
							<EllipsisIcon fill={color} svgProps={{width: 14, height: 14}} />
						)}
						getItems={getPanelItems}
						variant={null}
					/>
				</ActionTooltip>
			) : (
				<ActionTooltip
					label="Split right"
					shortcut={shortcut}
					delay={800}
					dismissOnClick
				>
					<InlineAction
						variant={null}
						aria-label="Split right"
						aria-keyshortcuts={
							shortcut ? (isMac ? 'Meta+\\' : 'Control+\\') : undefined
						}
						disabled={!panel.selected}
						className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
						onClick={splitRight}
						renderAction={(color) => (
							<SplitPanelIcon color={color} side="right" />
						)}
					/>
				</ActionTooltip>
			)}
			<SidebarCollapserControl side="right" />
		</div>
	);
};
