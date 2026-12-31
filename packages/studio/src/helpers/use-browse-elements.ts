import {useCallback, useContext} from 'react';
import type {CanvasContent} from 'remotion';
import {
	EditorPanelContext,
	EditorPanelsContext,
	type EditorPanel,
} from '../state/editor-panels';

const minimumWidthForSplit = 1000;

export const useBrowseElements = () => {
	const {panels, dispatch, scroller} = useContext(EditorPanelsContext);
	const panel = useContext(EditorPanelContext)!;

	return useCallback(
		(libraryUrl: string | null) => {
			const hasTab = (candidate: EditorPanel) =>
				candidate.tabs.some(
					(tab) =>
						tab.type === 'elements' ||
						(tab.type === 'element-library' && tab.libraryUrl === libraryUrl),
				);
			const existing = hasTab(panel) ? panel : panels.find(hasTab);
			const {selected} = panel;
			const split =
				!existing &&
				selected?.type === 'composition' &&
				(scroller.current?.clientWidth ?? 0) >= minimumWidthForSplit;
			const content: CanvasContent =
				libraryUrl === null
					? {type: 'elements'}
					: {type: 'element-library', libraryUrl};
			if (split) {
				dispatch({
					type: 'beside',
					panelId: panel.id,
					content,
					move: false,
					index: null,
				});
				return;
			}

			dispatch({
				type: 'open',
				panelId: (existing ?? panel).id,
				content,
				index: null,
			});
		},
		[dispatch, panel, panels, scroller],
	);
};
