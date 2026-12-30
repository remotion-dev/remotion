import {useCallback, useContext} from 'react';
import {
	EditorPanelContext,
	EditorPanelsContext,
	type ElementsContent,
} from '../state/editor-panels';

const minimumWidthForSplit = 1000;

export const useBrowseElements = () => {
	const {panels, dispatch, scroller} = useContext(EditorPanelsContext);
	const panel = useContext(EditorPanelContext)!;

	return useCallback(
		(libraryUrl: string | null) => {
			const existing = panel.tabs.some((tab) => tab.type === 'elements')
				? panel
				: panels.find((p) => p.tabs.some((tab) => tab.type === 'elements'));
			const {selected} = panel;
			const split =
				!existing &&
				selected?.type === 'composition' &&
				(scroller.current?.clientWidth ?? 0) >= minimumWidthForSplit;
			const content: ElementsContent = {
				type: 'elements',
				libraryUrl,
				targetCompositionId: null,
			};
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

			const destination = existing ?? panel;
			const localTarget =
				selected?.type === 'composition'
					? selected.compositionId
					: selected?.type === 'elements'
						? selected.targetCompositionId
						: null;
			dispatch({
				type: 'open',
				panelId: destination.id,
				content:
					destination.id === panel.id
						? {...content, targetCompositionId: localTarget}
						: content,
				index: null,
			});
		},
		[dispatch, panel, panels, scroller],
	);
};
