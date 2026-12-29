import React, {useCallback, useContext} from 'react';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../../helpers/hoverable';
import {areKeyboardShortcutsDisabled} from '../../helpers/use-keybinding';
import {useKeyboardShortcutLabel} from '../../helpers/use-keyboard-shortcut-label';
import {SearchIcon} from '../../icons/search';
import {SetSelectedModalContext} from '../../state/modals';
import {ActionTooltip} from '../ActionTooltip';
import {InlineAction} from '../InlineAction';
import {navigationIconButtonStyle} from '../layout';

export const QuickSwitcherButton: React.FC<{
	readonly mode: 'assets' | 'compositions';
}> = ({mode}) => {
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
