import React, {useCallback, useContext} from 'react';
import {LIGHT_TEXT, WHITE, WHITE_ALPHA_06} from '../../helpers/colors';
import {
	FOCUS_VISIBLE_ONLY_CLASS_NAME,
	HOVERABLE_CLASS_NAME,
	hoverableStyle,
} from '../../helpers/hoverable';
import {areKeyboardShortcutsDisabled} from '../../helpers/use-keybinding';
import {useKeyboardShortcutLabel} from '../../helpers/use-keyboard-shortcut-label';
import {SearchIcon} from '../../icons/search';
import {SetSelectedModalContext} from '../../state/modals';
import {useZIndex} from '../../state/z-index';
import {ActionTooltip} from '../ActionTooltip';
import type {ExplorerSidebarPanel} from '../ExplorerPanelRef';
import {InlineAction} from '../InlineAction';
import {KeyboardShortcutLabel} from '../KeyboardShortcutLabel';
import {navigationIconButtonStyle} from '../layout';

const quickSwitcherTrigger: React.CSSProperties = {
	borderRadius: 4,
	padding: '4px 10px 4px 12px',
	fontSize: 12,
	cursor: 'default',
	display: 'flex',
	alignItems: 'center',
	justifyContent: 'space-between',
	border: 'none',
	flex: 1,
	appearance: 'none',
	userSelect: 'none',
	WebkitUserSelect: 'none',
	...hoverableStyle({
		idleBackground: WHITE_ALPHA_06,
		hoverBackground: WHITE_ALPHA_06,
		idleColor: LIGHT_TEXT,
		hoverColor: WHITE,
	}),
};

const shortcutLabel: React.CSSProperties = {
	fontSize: 11,
	opacity: 'var(--remotion-studio-explorer-shortcut-opacity)',
};

export const QuickSwitcherButton: React.FC<{
	readonly mode: ExplorerSidebarPanel;
	readonly variant: 'toolbar' | 'explorer-search';
}> = ({mode, variant}) => {
	const {tabIndex} = useZIndex();
	const {setSelectedModal} = useContext(SetSelectedModalContext);

	const openQuickSwitcher = useCallback(() => {
		setSelectedModal({
			type: 'quick-switcher',
			mode,
			invocationTimestamp: Date.now(),
			assetSelection: null,
			compositionSelection: null,
		});
	}, [mode, setSelectedModal]);
	const quickSwitcherShortcut = useKeyboardShortcutLabel('quickSwitcher');
	const shortcut = areKeyboardShortcutsDisabled()
		? null
		: quickSwitcherShortcut;

	if (variant === 'explorer-search') {
		return (
			<button
				type="button"
				style={quickSwitcherTrigger}
				onClick={openQuickSwitcher}
				tabIndex={tabIndex}
				className={`${HOVERABLE_CLASS_NAME} ${FOCUS_VISIBLE_ONLY_CLASS_NAME}`}
			>
				Search...
				{shortcut ? (
					<KeyboardShortcutLabel shortcut={shortcut} style={shortcutLabel} />
				) : null}
			</button>
		);
	}

	return (
		<ActionTooltip
			label="Quick Switcher"
			shortcut={shortcut}
			delay={400}
			dismissOnClick
		>
			<InlineAction
				variant={null}
				aria-label="Quick Switcher"
				style={navigationIconButtonStyle}
				onClick={openQuickSwitcher}
				className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
				renderAction={(color) => (
					<SearchIcon color={color} width={16} height={16} />
				)}
			/>
		</ActionTooltip>
	);
};
