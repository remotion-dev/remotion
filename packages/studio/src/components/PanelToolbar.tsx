import React, {useContext, useEffect} from 'react';
import {TIMELINE_BACKGROUND_COLOR} from '../helpers/colors';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../helpers/hoverable';
import {useMobileLayout} from '../helpers/mobile-layout';
import {useKeybinding} from '../helpers/use-keybinding';
import {useResponsiveSidebarStatus} from '../helpers/use-responsive-sidebar-status';
import {EllipsisIcon} from '../icons/ellipsis';
import {EditorPanelContext, EditorPanelsContext} from '../state/editor-panels';
import {SidebarContext} from '../state/sidebar';
import {ActionTooltip} from './ActionTooltip';
import {CanvasTabs} from './CanvasTabs';
import {InlineDropdown} from './InlineDropdown';
import {MENU_TOOLBAR_HEIGHT} from './menu-toolbar-height';
import {COLLAPSED_MENU_WIDTH} from './MenuToolbar';
import {usePanelActions} from './panel-menu-items';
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
	const {panels} = useContext(EditorPanelsContext);
	const {id, selected} = useContext(EditorPanelContext)!;
	const {openBeside, getPanelItems, split} = usePanelActions();
	const {sidebarCollapsedDuringDrag} = useContext(SidebarContext);
	const separateRow = useMobileLayout() && split;
	const collapsed =
		useResponsiveSidebarStatus('left') === 'collapsed' ||
		sidebarCollapsedDuringDrag === 'left';
	const keybindings = useKeybinding();

	useEffect(() => {
		if (split || !selected || selected.type === 'settings') {
			return;
		}

		const key = keybindings.registerKeybinding({
			event: 'keydown',
			action: 'splitRight',
			triggerIfInputFieldFocused: false,
			preventDefault: true,
			keepRegisteredWhenNotHighestContext: false,
			callback: (event) => {
				if (!event.repeat && !event.defaultPrevented && !event.isComposing) {
					openBeside(selected);
				}
			},
		});
		return key.unregister;
	}, [keybindings, openBeside, selected, split]);

	return (
		<div
			className="css-reset"
			style={{
				...toolbar,
				paddingLeft:
					!separateRow && collapsed && id === panels[0].id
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
			) : null}
			<SidebarCollapserControl side="right" />
		</div>
	);
};
