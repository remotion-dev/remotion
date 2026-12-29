import {useCallback, useContext} from 'react';
import type {CanvasContent} from 'remotion';
import {isSpecialTab} from '../helpers/is-special-tab';
import {areKeyboardShortcutsDisabled} from '../helpers/use-keybinding';
import {EditorPanelContext, EditorPanelsContext} from '../state/editor-panels';
import {SetSelectedModalContext} from '../state/modals';
import {SidebarContext} from '../state/sidebar';
import {getPrimaryKeyboardShortcutLabel} from './keyboard-shortcuts';
import type {ComboboxValue, SelectionItem} from './NewComposition/ComboBox';

const panelItem = (
	id: string,
	label: string,
	onClick: () => void,
): SelectionItem => ({
	id,
	type: 'item',
	value: id,
	label,
	keyHint: null,
	leftItem: null,
	onClick,
	quickSwitcherLabel: null,
	subMenu: null,
});

export const usePanelActions = () => {
	const {panels, activeId, dispatch} = useContext(EditorPanelsContext);
	const current =
		useContext(EditorPanelContext) ??
		panels.find((panel) => panel.id === activeId);
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const {setLeftSidebarOverlayOpen} = useContext(SidebarContext);
	const panelId = current?.id ?? activeId;
	const split = panels.length > 1;
	const destination = !split
		? 'new'
		: panels[0].id === panelId
			? 'right'
			: 'left';

	const openNewTab = useCallback(() => {
		dispatch({type: 'open', panelId, content: {type: 'new'}, index: null});
	}, [dispatch, panelId]);
	const newTabItem = useCallback(
		() => ({
			...panelItem('new-canvas-tab', 'New Tab', openNewTab),
			quickSwitcherLabel: 'New tab',
		}),
		[openNewTab],
	);

	const openBeside = useCallback(
		(content: CanvasContent) => {
			setSelectedModal(null);
			setLeftSidebarOverlayOpen(false);
			dispatch({type: 'beside', panelId, content, move: false, index: null});
		},
		[dispatch, panelId, setLeftSidebarOverlayOpen, setSelectedModal],
	);

	const openItem = useCallback(
		(content: CanvasContent) =>
			panelItem('open-in-panel', `Open in ${destination} panel`, () =>
				openBeside(content),
			),
		[destination, openBeside],
	);
	const splitRightItem = useCallback(
		(content: CanvasContent): SelectionItem => ({
			...panelItem('split-right', 'Split right', () => openBeside(content)),
			keyHint:
				areKeyboardShortcutsDisabled() || isSpecialTab(content)
					? null
					: getPrimaryKeyboardShortcutLabel('splitRight'),
		}),
		[openBeside],
	);
	const moveItem = useCallback(
		(content: CanvasContent) =>
			panelItem('move-to-panel', `Move to ${destination} panel`, () => {
				dispatch({type: 'beside', panelId, content, move: true, index: null});
			}),
		[destination, dispatch, panelId],
	);

	const closePanelItem = useCallback(
		() =>
			panelItem('close-panel', 'Close panel', () =>
				dispatch({type: 'close-panel', panelId}),
			),
		[dispatch, panelId],
	);

	const getPanelItems = useCallback(
		(placement: 'toolbar' | 'quick-switcher' | 'tab-bar'): ComboboxValue[] => {
			if (!current) {
				return [];
			}

			const {selected} = current;
			if (!split) {
				return selected ? [splitRightItem(selected)] : [];
			}

			const other = panels.find((p) => p.id !== panelId)!;
			return [
				...(placement !== 'tab-bar' && selected
					? [
							{
								...moveItem(selected),
								label: `Move tab to ${destination} panel`,
							},
							{type: 'divider' as const, id: 'panel-divider'},
						]
					: []),
				panelItem('close-other-panel', 'Close other panel', () =>
					dispatch({type: 'close-panel', panelId: other.id}),
				),
				closePanelItem(),
			];
		},
		[
			closePanelItem,
			current,
			dispatch,
			moveItem,
			splitRightItem,
			panelId,
			panels,
			split,
			destination,
		],
	);

	return {
		openNewTab,
		newTabItem,
		openBeside,
		openItem,
		splitRightItem,
		moveItem,
		closePanelItem,
		getPanelItems,
		split,
	};
};
