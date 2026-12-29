import {useCallback, useContext} from 'react';
import type {CanvasContent} from 'remotion';
import {isMac} from '../helpers/is-mac';
import {areKeyboardShortcutsDisabled} from '../helpers/use-keybinding';
import {EditorPanelContext, EditorPanelsContext} from '../state/editor-panels';
import {SetSelectedModalContext} from '../state/modals';
import {SidebarContext} from '../state/sidebar';
import type {ComboboxValue, SelectionItem} from './NewComposition/ComboBox';

export const getPanelShortcut = () => {
	if (areKeyboardShortcutsDisabled()) {
		return null;
	}

	return isMac ? '⌘\\' : 'Ctrl+\\';
};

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

	const getPanelItems = useCallback((): ComboboxValue[] => {
		if (!current) {
			return [];
		}

		const {selected} = current;
		if (!split) {
			if (!selected) {
				return [];
			}

			return [
				{
					...panelItem('split-right', 'Split right', () =>
						openBeside(selected),
					),
					keyHint: getPanelShortcut(),
				},
			];
		}

		const other = panels.find((p) => p.id !== panelId)!;
		return [
			{
				...panelItem('focus-panel', `Focus ${destination} panel`, () =>
					dispatch({type: 'focus', panelId: other.id}),
				),
				keyHint: getPanelShortcut(),
			},
			...(selected
				? [
						{...moveItem(selected), label: `Move tab to ${destination} panel`},
						{type: 'divider' as const, id: 'panel-divider'},
					]
				: []),
			panelItem('swap-panels', 'Swap panels', () =>
				dispatch({type: 'swap', panelId}),
			),
			panelItem('merge-panels', 'Merge all tabs', () =>
				dispatch({type: 'merge', panelId}),
			),
			{type: 'divider', id: 'close-panel-divider'},
			panelItem('close-other-panel', 'Close other panel', () =>
				dispatch({type: 'close-panel', panelId: other.id}),
			),
			closePanelItem(),
		];
	}, [
		closePanelItem,
		current,
		dispatch,
		moveItem,
		openBeside,
		panelId,
		panels,
		split,
		destination,
	]);

	return {
		openBeside,
		openItem,
		moveItem,
		closePanelItem,
		getPanelItems,
		split,
		destination,
	};
};
